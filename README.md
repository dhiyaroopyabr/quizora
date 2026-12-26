# Quizora

Quizora is a real-time multiplayer quiz platform built with React, TypeScript, Socket.IO, PostgreSQL and Redis. It includes a responsive animated player experience, host quiz builder, private/public rooms, spectators, synchronized timers, server-side scoring, live leaderboards, reconnects, moderation controls and persistent game history.

## What is included

- Concurrent six-character quiz rooms, nickname reconnects, private passwords and spectator mode.
- Host quiz builder with single-select, multiple-select and true/false questions, optional question image URLs, timers and configurable points.
- Socket.IO game events and Redis-backed room state plus the Redis adapter for multi-instance broadcasts.
- PostgreSQL persistence for quizzes, questions, sessions, players and unique per-player question answers.
- Response-time weighted scoring; the server checks deadlines and rejects duplicate submissions.
- Live answer status, leaderboard, pause/resume/skip/end and participant removal controls.
- Game history and a Docker Compose setup for PostgreSQL and Redis.

## Run locally (Windows, macOS or Linux)

1. Install Node.js 22 or later and Docker Desktop (with its Linux container engine running).
2. Open a terminal in this project folder.
3. Start the databases:

   ```sh
   docker compose up -d
   ```

4. Copy `.env.example` to `.env` in the project root. The example credentials are for local development only; keep `.env` private.
5. Install dependencies and prepare the database:

   ```sh
   npm install
   npm run db:generate
   npm run db:deploy
   npm run db:seed
   ```

   Prisma will create the tables in the PostgreSQL container. Seeding adds two example quizzes and safely leaves existing quiz titles alone.
6. Start the API and web app:

   ```sh
   npm run dev
   ```

7. Open `http://localhost:5173` in two browser windows. Create a room in one, share its six-character code, and join from the other.

The API health endpoint is `http://localhost:4000/api/health`. Stop the app with Ctrl+C; stop the local database containers with `docker compose down`. To also delete all local database data, run `docker compose down -v`.

## Production container

The included `Dockerfile` builds the client and server into one Node image and applies committed Prisma migrations on startup. Provide `DATABASE_URL`, `REDIS_URL`, and `CLIENT_ORIGIN` for your deployment platform. The root `docker-compose.yml` is intentionally the local database stack; deploy the app image with managed PostgreSQL/Redis or add an app service with production secrets before exposing it publicly.

## Architecture

```text
Browser (React + Framer Motion)
  ├── REST /api ── Express ── Prisma ── PostgreSQL (durable data)
  └── Socket.IO ── game service ── Redis room state + Redis Socket.IO adapter
                                      └── multi-server room broadcasts
```

`server/index.ts` validates every client payload with Zod. The Redis room record is the live session state, and a short Redis lock serializes state-changing events across server instances. PostgreSQL stores the durable quiz/session/player/answer record. Socket.IO rooms isolate broadcasts by room code. Client countdowns display the server deadline; the server remains authoritative for submissions.

## API and events

- REST: `GET /api/health`, `GET /api/quizzes`, `POST /api/quizzes`, `GET /api/history`, `GET /api/stats/:name`.
- Client events: `room:create`, `room:join`, `game:start`, `answer:submit`, `host:control`.
- Server events: `room:state`, `game:started`, `question:reveal`, `question:next`, `game:paused`, `game:resumed`, `game:ended`, `room:removed`.

## Notes for a public deployment

Use TLS, strong database/Redis credentials, a restrictive `CLIENT_ORIGIN`, and managed persistent services. Add authentication and host ownership before exposing quiz management to untrusted users. The room password is stored as a salted one-way scrypt digest; room/player identity currently uses a reconnectable nickname rather than an account. Add rate limiting and a media upload/storage provider if accepting public quiz creation at scale.
