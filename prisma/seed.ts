import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
const prisma=new PrismaClient();
const samples=[
 {title:'The curious mind',description:'A quick round for people who notice things.',questions:[
  {text:'Which planet has the most moons currently confirmed?',choices:['Jupiter','Saturn','Neptune','Uranus'],correctAnswers:['Saturn'],type:'single',timeLimit:20,points:1000},
  {text:'What is the only mammal capable of true flight?',choices:['Flying squirrel','Bat','Sugar glider','Colugo'],correctAnswers:['Bat'],type:'single',timeLimit:15,points:1000},
  {text:'Which of these are primary colors of light?',choices:['Red','Green','Blue','Yellow'],correctAnswers:['Red','Green','Blue'],type:'multiple',timeLimit:20,points:1200},
  {text:'A day on Venus is longer than its year.',choices:['True','False'],correctAnswers:['True'],type:'boolean',timeLimit:15,points:1000},
  {text:'What is the smallest country in the world?',choices:['Monaco','San Marino','Vatican City','Liechtenstein'],correctAnswers:['Vatican City'],type:'single',timeLimit:20,points:1000},
  {text:'Which language has the most native speakers worldwide?',choices:['English','Spanish','Mandarin Chinese','Hindi'],correctAnswers:['Mandarin Chinese'],type:'single',timeLimit:20,points:1000},
  {text:'How many hearts does an octopus have?',choices:['One','Two','Three','Four'],correctAnswers:['Three'],type:'single',timeLimit:15,points:1000},
  {text:'What is the chemical symbol for gold?',choices:['Ag','Au','Gd','Go'],correctAnswers:['Au'],type:'single',timeLimit:15,points:1000}
 ]},
 {title:'Screen time, main character',description:'Movies, shows and the stuff we quote at dinner.',questions:[
  {text:'Which fictional city is home to Batman?',choices:['Metropolis','Gotham City','Star City','Central City'],correctAnswers:['Gotham City'],type:'single',timeLimit:15,points:1000},
  {text:'Which colors make up the classic lightsaber colors?',choices:['Blue','Green','Red','Purple'],correctAnswers:['Blue','Green','Red','Purple'],type:'multiple',timeLimit:20,points:1200},
  {text:'In The Office, what is the name of the paper company?',choices:['Dunder Mifflin','Vance Refrigeration','Wernham Hogg','Staples'],correctAnswers:['Dunder Mifflin'],type:'single',timeLimit:15,points:1000},
  {text:'The first feature-length animated film was made by Disney.',choices:['True','False'],correctAnswers:['False'],type:'boolean',timeLimit:20,points:1000},
  {text:'What is the name of the coffee shop in Friends?',choices:['Central Perk','The Grind','Coffee Bean','Monk’s Café'],correctAnswers:['Central Perk'],type:'single',timeLimit:15,points:1000}
 ]}
];
for(const quiz of samples){const existing=await prisma.quiz.findFirst({where:{title:quiz.title}});if(existing)continue;await prisma.quiz.create({data:{title:quiz.title,description:quiz.description,questions:{create:quiz.questions.map((q,order)=>({...q,order}))}}});}
console.log(`Seeded ${samples.length} sample quizzes (existing titles left intact).`);
await prisma.$disconnect();
