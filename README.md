# Quizora

### Real-time multiplayer quizzes, built for the room

Quizora is a full-stack multiplayer quiz platform. A host creates a quiz and opens a room; players join with a six-character code, answer timed questions together, and follow the standings as scores change.

**React · TypeScript · Socket.IO · Express · PostgreSQL · Prisma · Redis · Docker Compose**

## Product tour

- Build quizzes with single-answer, multiple-select, true/false, and image-based questions.
- Create public or password-protected rooms and invite players with a code or shareable link.
- Start, pause, resume, skip, or end a game; remove participants when needed.
- Let players join as competitors or spectators. Reconnecting players can rejoin by room and nickname.
- Watch synchronized question timers, answer status, live standings, round reveals, and final results.
- Review completed games and look up nickname-based performance statistics.

## Engineering highlights

### Server-authoritative game state

The server owns question deadlines, accepted answers, response times, and scoring. It validates each answer against the active question, rejects late or duplicate submissions, and calculates points from correctness and response speed. Clients render the timer from the server deadline and timestamp, keeping the displayed clock aligned across players.

### Real-time coordination

Socket.IO carries room events and live score changes. Redis stores active room state and provides short-lived locks around state-changing operations. Separate Redis publisher and subscriber clients support the Socket.IO Redis adapter, allowing instances to coordinate broadcasts without using a subscriber connection for normal data commands.

### Durable history and analytics

PostgreSQL stores quizzes, questions, sessions, players, and answers through Prisma. Redis holds the active game state; PostgreSQL keeps the records used for completed-game history and player statistics.

## Run the complete app

Requires Docker Engine or Docker Desktop with Compose enabled.

```sh
docker compose up --build
```

Open [http://localhost:4000](http://localhost:4000). Compose starts the app, PostgreSQL, and Redis. On startup the app applies Prisma migrations and seeds two example quizzes. Open a second browser window to join a room.

Stop with `Ctrl+C` or `docker compose down`. To remove the local database and Redis volumes too, run `docker compose down -v`.

## Run in development mode

Requires Node.js 22 or later, npm, and Docker Compose.

1. Copy `.env.example` to `.env`.
2. Start PostgreSQL and Redis:

   ```sh
   docker compose up -d postgres redis
   ```

3. Install dependencies and prepare the database:

   ```sh
   npm ci
   npm run db:generate
   npm run db:deploy
   npm run db:seed
   ```

4. Start the API and Vite client:

   ```sh
   npm run dev
   ```

Open [http://localhost:5173](http://localhost:5173). Vite proxies API and Socket.IO requests to the Express server on port 4000.

| Command | Purpose |
| --- | --- |
| `npm run build` | Build the production client and TypeScript server |
| `npm run db:generate` | Generate Prisma Client |
| `npm run db:deploy` | Apply committed migrations |
| `npm run db:seed` | Add example quizzes if their titles are absent |

## System design

```text
Browser clients
   │ REST + Socket.IO
   ▼
Express + Socket.IO ───── Redis
   │                      ├─ active room state and short-lived locks
   │                      └─ Socket.IO pub/sub adapter
   ▼
PostgreSQL via Prisma
   ├─ quizzes and questions
   └─ sessions, players, and answers
```

Room events are scoped by room code. Answer submission is serialized per room before the server updates the player score and broadcasts fresh state. A disconnected player is marked offline; a returning player can reclaim their seat using the room code and nickname.

## API and real-time events

| Interface | Examples |
| --- | --- |
| REST | `GET /api/health`, `GET /api/quizzes`, `POST /api/quizzes`, `GET /api/history`, `GET /api/stats/:name` |
| Client socket events | `room:create`, `room:join`, `game:start`, `answer:submit`, `host:control` |
| Server socket events | `room:state`, `question:reveal`, `question:next`, `game:paused`, `game:resumed`, `game:ended`, `room:removed` |

## Repository map

```text
src/                 React application and responsive styles
server/index.ts      Express API and Socket.IO game server
prisma/              Data model, migrations, and seed quizzes
docker-compose.yml   App, PostgreSQL, and Redis services
Dockerfile           Multi-stage production image
```

## Scope and next steps

Player identity is nickname-based and stats are looked up by nickname; account authentication and host ownership are not included. Before a public deployment, add authentication, rate limits, TLS, production secrets, and a restrictive `CLIENT_ORIGIN`. The credentials in the local Compose file are for development only.
