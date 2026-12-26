CREATE TABLE "Quiz" (
  "id" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "description" TEXT NOT NULL DEFAULT '',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Quiz_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "Question" (
  "id" TEXT NOT NULL,
  "quizId" TEXT NOT NULL,
  "text" TEXT NOT NULL,
  "imageUrl" TEXT,
  "type" TEXT NOT NULL DEFAULT 'single',
  "choices" JSONB NOT NULL,
  "correctAnswers" JSONB NOT NULL,
  "timeLimit" INTEGER NOT NULL DEFAULT 20,
  "points" INTEGER NOT NULL DEFAULT 1000,
  "order" INTEGER NOT NULL,
  CONSTRAINT "Question_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "Session" (
  "id" TEXT NOT NULL,
  "roomCode" TEXT NOT NULL,
  "quizId" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'lobby',
  "isPrivate" BOOLEAN NOT NULL DEFAULT false,
  "passwordHash" TEXT,
  "startedAt" TIMESTAMP(3),
  "endedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Session_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "Player" (
  "id" TEXT NOT NULL,
  "sessionId" TEXT NOT NULL,
  "nickname" TEXT NOT NULL,
  "socketId" TEXT,
  "isSpectator" BOOLEAN NOT NULL DEFAULT false,
  "score" INTEGER NOT NULL DEFAULT 0,
  "connected" BOOLEAN NOT NULL DEFAULT true,
  "joinedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Player_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "Answer" (
  "id" TEXT NOT NULL,
  "playerId" TEXT NOT NULL,
  "questionId" TEXT NOT NULL,
  "selected" JSONB NOT NULL,
  "correct" BOOLEAN NOT NULL,
  "pointsAwarded" INTEGER NOT NULL DEFAULT 0,
  "responseMs" INTEGER NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Answer_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "Session_roomCode_key" ON "Session"("roomCode");
CREATE INDEX "Player_sessionId_score_idx" ON "Player"("sessionId", "score");
CREATE UNIQUE INDEX "Answer_playerId_questionId_key" ON "Answer"("playerId", "questionId");
ALTER TABLE "Question" ADD CONSTRAINT "Question_quizId_fkey" FOREIGN KEY ("quizId") REFERENCES "Quiz"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Session" ADD CONSTRAINT "Session_quizId_fkey" FOREIGN KEY ("quizId") REFERENCES "Quiz"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Player" ADD CONSTRAINT "Player_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "Session"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Answer" ADD CONSTRAINT "Answer_playerId_fkey" FOREIGN KEY ("playerId") REFERENCES "Player"("id") ON DELETE CASCADE ON UPDATE CASCADE;
