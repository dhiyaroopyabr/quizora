import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { randomBytes, randomInt, randomUUID, scryptSync, timingSafeEqual } from 'node:crypto';
import { Server } from 'socket.io';
import { createAdapter } from '@socket.io/redis-adapter';
import { Redis } from 'ioredis';
import { PrismaClient } from '@prisma/client';
import { z } from 'zod';

const prisma = new PrismaClient();
const app = express();
const http = createServer(app);
const origin = process.env.CLIENT_ORIGIN ?? 'http://localhost:5173';
app.use(cors({ origin }));
app.use(express.json({ limit: '1mb' }));
const clientDist=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../dist');
app.use(express.static(clientDist));
const io = new Server(http, { cors: { origin }, pingInterval: 10_000, pingTimeout: 20_000 });
const redis = new Redis(process.env.REDIS_URL ?? 'redis://localhost:6379');
const pub = new Redis(process.env.REDIS_URL ?? 'redis://localhost:6379');
const sub = new Redis(process.env.REDIS_URL ?? 'redis://localhost:6379');
io.adapter(createAdapter(pub, sub));

type Player = { id: string; name: string; score: number; socketId: string; connected: boolean; spectator: boolean; answered: boolean };
type Room = { code: string; quizId: string; title: string; hostId: string; status: 'lobby'|'question'|'between'|'ended'|'paused'; isPrivate: boolean; passwordHash?: string; players: Player[]; questions: any[]; questionIndex: number; questionStartedAt: number; questionEndsAt: number; pausedRemainingMs?: number; answers: Record<string, { selected: string[]; correct: boolean; points: number; responseMs: number }> };
const key = (code: string) => `quizora:room:${code}`;
const readRoom = async (code: string) => { const value = await redis.get(key(code)); return value ? JSON.parse(value) as Room : null; };
const saveRoom = (room: Room) => redis.set(key(room.code), JSON.stringify(room), 'EX', 21_600);
const makeCode = () => Array.from({length: 6}, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[randomInt(32)]).join('');
const roomState = (room: Room) => ({ code: room.code, title: room.title, status: room.status, isPrivate: room.isPrivate, questionIndex: room.questionIndex, questionCount: room.questions.length, questionEndsAt: room.questionEndsAt, serverNow:Date.now(), players: room.players.map(p => ({id:p.id,name:p.name,score:p.score,connected:p.connected,spectator:p.spectator,answered:p.answered})), question: room.status === 'question' ? ((q) => ({id:q.id,text:q.text,imageUrl:q.imageUrl,type:q.type,choices:q.choices,timeLimit:q.timeLimit,points:q.points}))(room.questions[room.questionIndex]) : null });
const emitState = async (room: Room) => { await saveRoom(room); io.to(room.code).emit('room:state', roomState(room)); };
const hashPassword = (password: string) => { const salt=randomBytes(16).toString('hex'); return `${salt}:${scryptSync(password,salt,32).toString('hex')}`; };
const withLock = async <T>(code: string, task: () => Promise<T>): Promise<T> => {
  const lockKey = `${key(code)}:lock`, token = randomUUID();
  let acquired = false;
  for (let i=0; i<40; i++) { if (await redis.set(lockKey, token, 'PX', 10_000, 'NX')) { acquired=true; break; } await new Promise(resolve=>setTimeout(resolve,25)); }
  if (!acquired) throw new Error('Room is busy. Please try again.');
  try { return await task(); } finally { if (await redis.get(lockKey) === token) await redis.del(lockKey); }
};
const leaderboard = (room: Room) => room.players.filter(p=>!p.spectator).sort((a,b)=>b.score-a.score).map((p,i)=>({rank:i+1,id:p.id,name:p.name,score:p.score,connected:p.connected}));

app.get('/api/health', async (_req,res) => res.json({ok:true,service:'quizora-api',redis:redis.status}));
app.get('/api/quizzes', async (_req,res) => res.json(await prisma.quiz.findMany({include:{_count:{select:{questions:true}}},orderBy:{createdAt:'desc'}})));
app.post('/api/quizzes', async (req,res) => {
  const parsed = z.object({title:z.string().trim().min(3).max(100),description:z.string().max(500).optional(),questions:z.array(z.object({text:z.string().trim().min(5).max(500),choices:z.array(z.string().min(1).max(160)).min(2).max(6),correctAnswers:z.array(z.string()).min(1),type:z.enum(['single','multiple','boolean']).default('single'),timeLimit:z.number().int().min(5).max(120).default(20),points:z.number().int().min(100).max(5000).default(1000),imageUrl:z.string().url().optional()})).min(1).max(50)}).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({error:parsed.error.flatten()});
  const invalidQuestion=parsed.data.questions.find(question=>
    new Set(question.choices).size!==question.choices.length||
    new Set(question.correctAnswers).size!==question.correctAnswers.length||
    question.correctAnswers.some(answer=>!question.choices.includes(answer))||
    (question.type==='boolean'&&(question.choices.length!==2||!['True','False'].every(answer=>question.choices.includes(answer))))||
    (question.type!=='multiple'&&question.correctAnswers.length!==1)
  );
  if(invalidQuestion)return res.status(400).json({error:'Questions need unique choices and valid correct answers.'});
  const {questions,...data}=parsed.data;
  res.status(201).json(await prisma.quiz.create({data:{...data,questions:{create:questions.map((q,order)=>({...q,order}))}}}));
});
app.get('/api/history', async (_req,res) => res.json(await prisma.session.findMany({where:{status:'ended'},include:{quiz:true,players:{orderBy:{score:'desc'},take:10}},orderBy:{endedAt:'desc'},take:30})));
app.get('/api/stats/:name', async (req,res) => {
  const players=await prisma.player.findMany({
    where:{nickname:{equals:req.params.name,mode:'insensitive'},session:{is:{status:'ended'}}},
    include:{answers:true,session:{include:{players:true}}}
  });
  const answers=players.flatMap(p=>p.answers);
  const wins=players.filter(p=>p.session.players.filter(q=>!q.isSpectator).sort((a,b)=>b.score-a.score)[0]?.id===p.id).length;
  res.json({
    games:players.length,
    wins,
    bestScore:Math.max(0,...players.map(p=>p.score)),
    totalScore:players.reduce((n,p)=>n+p.score,0),
    questionsAnswered:answers.length,
    accuracy:answers.length?Math.round(answers.filter(a=>a.correct).length/answers.length*100):0,
    averageResponseMs:answers.length?Math.round(answers.reduce((n,a)=>n+a.responseMs,0)/answers.length):0
  });
});
app.get('*',(_req,res)=>res.sendFile(path.join(clientDist,'index.html')));

io.on('connection', socket => {
  socket.on('room:create', async (raw, ack=()=>{}) => {
    try {
      const input=z.object({quizId:z.string(),nickname:z.string().trim().min(2).max(20),isPrivate:z.boolean().default(false),password:z.string().min(4).max(64).optional()}).parse(raw);
      if(input.isPrivate&&!input.password)throw new Error('Private rooms need a password.');
      if(!input.isPrivate&&input.password)throw new Error('Public rooms should not include a password.');
      const quiz=await prisma.quiz.findUnique({where:{id:input.quizId},include:{questions:{orderBy:{order:'asc'}}}});
      if(!quiz||!quiz.questions.length) throw new Error('That quiz is unavailable.');
      let code=''; for(let i=0;i<12;i++){const candidate=makeCode();if(!await redis.exists(key(candidate))){code=candidate;break;}}
      if(!code) throw new Error('Could not reserve a room code. Try again.');
      const hostId=randomUUID(), passwordHash=input.password?hashPassword(input.password):undefined;
      const room:Room={code,quizId:quiz.id,title:quiz.title,hostId,status:'lobby',isPrivate:input.isPrivate,passwordHash,players:[{id:hostId,name:input.nickname,score:0,socketId:socket.id,connected:true,spectator:false,answered:false}],questions:quiz.questions,questionIndex:-1,questionStartedAt:0,questionEndsAt:0,answers:{}};
      await prisma.session.create({data:{roomCode:code,quizId:quiz.id,isPrivate:room.isPrivate,passwordHash,players:{create:{id:hostId,nickname:input.nickname,socketId:socket.id}}}});
      socket.data.playerId=hostId; socket.data.roomCode=code; socket.join(code); await saveRoom(room);
      ack({ok:true,room:roomState(room),playerId:hostId,host:true});
    } catch(error) { ack({ok:false,error:error instanceof Error?error.message:'Unable to create room.'}); }
  });
  socket.on('room:join', async (raw, ack=()=>{}) => {
    try {
      const input=z.object({code:z.string().length(6),nickname:z.string().trim().min(2).max(20),spectator:z.boolean().default(false),password:z.string().optional()}).parse(raw);
      const room=await readRoom(input.code.toUpperCase()); if(!room) throw new Error('Room not found. Check the code and try again.');
      if(room.isPrivate&&room.passwordHash){const [salt,expectedHex]=room.passwordHash.split(':'),actual=Buffer.from(scryptSync(input.password??'',salt,32).toString('hex'),'hex'),expected=Buffer.from(expectedHex,'hex');if(actual.length!==expected.length||!timingSafeEqual(actual,expected))throw new Error('That room password is incorrect.');}
      if(room.status==='ended')throw new Error('This game has ended.');
      let player=room.players.find(p=>p.name.toLowerCase()===input.nickname.toLowerCase());
      if(!input.spectator&&room.status!=='lobby'&&!player)throw new Error('This game already started. Join as a spectator instead.');
      if(player?.spectator!==input.spectator&&player)throw new Error('That nickname is already in use with a different player type.');
      if(player){if(player.connected)throw new Error('That nickname is already in the room.');player.socketId=socket.id;player.connected=true;await prisma.player.update({where:{id:player.id},data:{socketId:socket.id,connected:true}});}
      else {if(room.players.filter(p=>!p.spectator).length>=100)throw new Error('This room is full (100 players).');player={id:randomUUID(),name:input.nickname,score:0,socketId:socket.id,connected:true,spectator:input.spectator,answered:false};room.players.push(player);const session=await prisma.session.findUniqueOrThrow({where:{roomCode:room.code}});await prisma.player.create({data:{id:player.id,sessionId:session.id,nickname:player.name,socketId:socket.id,isSpectator:player.spectator}});}
      socket.data.playerId=player.id; socket.data.roomCode=room.code; socket.join(room.code); await emitState(room); ack({ok:true,room:roomState(room),playerId:player.id,host:player.id===room.hostId});
    } catch(error) { ack({ok:false,error:error instanceof Error?error.message:'Unable to join room.'}); }
  });
  socket.on('game:start', async (_raw,ack=()=>{}) => {
    try { const code=socket.data.roomCode; await withLock(code,async()=>{const room=await readRoom(code);if(!room||socket.data.playerId!==room.hostId)throw new Error('Only the host can start the game.');if(room.status!=='lobby')throw new Error('The game already started.');await prisma.session.update({where:{roomCode:code},data:{status:'playing',startedAt:new Date()}});room.status='question';room.questionIndex=0;room.questionStartedAt=Date.now();room.questionEndsAt=Date.now()+room.questions[0].timeLimit*1000;room.answers={};room.players.forEach(p=>p.answered=false);await emitState(room);io.to(code).emit('game:started',{questionIndex:0});setTimeout(()=>advanceIfExpired(code,room.questionEndsAt),room.questions[0].timeLimit*1000+50);});ack({ok:true}); }
    catch(error){ack({ok:false,error:error instanceof Error?error.message:'Unable to start game.'});}
  });
  socket.on('answer:submit', async (raw,ack=()=>{}) => {
    try {
      const submitted=z.object({selected:z.array(z.string().min(1)).min(1).max(6)}).parse(raw),code=socket.data.roomCode;
      await withLock(code,async()=>{
        const room=await readRoom(code),player=room?.players.find(p=>p.id===socket.data.playerId);
        if(!room||!player||player.spectator||room.status!=='question')throw new Error('There is no active question for you.');
        if(room.answers[player.id])throw new Error('Your answer is already locked in.');
        const now=Date.now();
        if(now>room.questionEndsAt)throw new Error('Time is up.');
        const q=room.questions[room.questionIndex],choices=q.choices as string[];
        if(new Set(submitted.selected).size!==submitted.selected.length||submitted.selected.some(answer=>!choices.includes(answer)))throw new Error('Choose valid answers from this question.');
        if(q.type!=='multiple'&&submitted.selected.length!==1)throw new Error('Choose exactly one answer.');
        const correct=[...submitted.selected].sort().join('|')===[...(q.correctAnswers as string[])].sort().join('|');
        const responseMs=now-room.questionStartedAt;
        const points=correct?Math.max(100,Math.round(q.points*(1-Math.min(responseMs,q.timeLimit*1000)/(q.timeLimit*1000)*0.5))):0;
        room.answers[player.id]={selected:submitted.selected,correct,points,responseMs};
        player.answered=true;player.score+=points;
        await prisma.answer.create({data:{playerId:player.id,questionId:q.id,selected:submitted.selected,correct,pointsAwarded:points,responseMs}});
        await prisma.player.update({where:{id:player.id},data:{score:{increment:points}}});
        await emitState(room);ack({ok:true,correct,points});
        if(room.players.filter(p=>!p.spectator&&p.connected).every(p=>room.answers[p.id]))await reveal(room);
      });
    } catch(error){ack({ok:false,error:error instanceof Error?error.message:'Unable to submit answer.'});}
  });
  socket.on('host:control', async (raw,ack=()=>{}) => {
    try { const input=z.object({action:z.enum(['pause','resume','skip','end','remove']),playerId:z.string().optional()}).parse(raw),code=socket.data.roomCode;await withLock(code,async()=>{const room=await readRoom(code);if(!room||socket.data.playerId!==room.hostId)throw new Error('Only the host can control this game.');if(input.action==='pause'&&room.status==='question'){room.pausedRemainingMs=Math.max(0,room.questionEndsAt-Date.now());room.status='paused';io.to(code).emit('game:paused',{remainingMs:room.pausedRemainingMs});}else if(input.action==='resume'&&room.status==='paused'){room.status='question';room.questionStartedAt=Date.now()-(room.questions[room.questionIndex].timeLimit*1000-(room.pausedRemainingMs??0));room.questionEndsAt=Date.now()+(room.pausedRemainingMs??0);delete room.pausedRemainingMs;io.to(code).emit('game:resumed',{questionEndsAt:room.questionEndsAt});setTimeout(()=>advanceIfExpired(code,room.questionEndsAt),Math.max(0,room.questionEndsAt-Date.now())+50);}else if(input.action==='skip'&&['question','paused'].includes(room.status)){await reveal(room,true);return;}else if(input.action==='end'){room.status='ended';await prisma.session.update({where:{roomCode:code},data:{status:'ended',endedAt:new Date()}});io.to(code).emit('game:ended',{leaderboard:leaderboard(room)});}else if(input.action==='remove'&&input.playerId){const target=room.players.find(p=>p.id===input.playerId);if(target&&target.id!==room.hostId){io.to(target.socketId).emit('room:removed');io.sockets.sockets.get(target.socketId)?.disconnect(true);room.players=room.players.filter(p=>p.id!==input.playerId);await prisma.player.delete({where:{id:target.id}});}}await emitState(room);});ack({ok:true}); }
    catch(error){ack({ok:false,error:error instanceof Error?error.message:'Control failed.'});}
  });
  socket.on('disconnect',async()=>{const code=socket.data.roomCode,id=socket.data.playerId;if(!code||!id)return;try{await withLock(code,async()=>{const room=await readRoom(code);if(!room)return;const player=room.players.find(p=>p.id===id);if(player&&player.socketId===socket.id){player.connected=false;await prisma.player.update({where:{id},data:{connected:false}});await emitState(room);}});}catch{}});
});

async function reveal(room:Room,skipped=false){room.status='between';const question=room.questions[room.questionIndex];await emitState(room);io.to(room.code).emit('question:reveal',{questionIndex:room.questionIndex,correctAnswers:question.correctAnswers,leaderboard:leaderboard(room),skipped});setTimeout(async()=>{try{await withLock(room.code,async()=>{const current=await readRoom(room.code);if(!current||current.status!=='between'||current.questionIndex!==room.questionIndex)return;if(current.questionIndex+1>=current.questions.length){current.status='ended';await prisma.session.update({where:{roomCode:current.code},data:{status:'ended',endedAt:new Date()}});await emitState(current);io.to(current.code).emit('game:ended',{leaderboard:leaderboard(current)});return;}current.questionIndex++;current.status='question';current.questionStartedAt=Date.now();current.questionEndsAt=Date.now()+current.questions[current.questionIndex].timeLimit*1000;current.answers={};current.players.forEach(p=>p.answered=false);await emitState(current);io.to(current.code).emit('question:next',{questionIndex:current.questionIndex});setTimeout(()=>advanceIfExpired(current.code,current.questionEndsAt),current.questions[current.questionIndex].timeLimit*1000+50);});}catch{}},5000);}
async function advanceIfExpired(code:string,deadline:number){try{await withLock(code,async()=>{const room=await readRoom(code);if(room?.status==='question'&&room.questionEndsAt===deadline&&Date.now()>=deadline)await reveal(room);});}catch{}}
const port=Number(process.env.PORT??4000);http.listen(port,()=>console.log(`Quizora server listening on :${port}`));
process.on('SIGTERM',async()=>{await prisma.$disconnect();redis.disconnect();pub.disconnect();sub.disconnect();http.close();});
