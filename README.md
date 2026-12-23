# 🏰 TS_MBTI_Choose_Who_You_Are!

An MBTI personality test set in a magic academy: answer 36 questions, get sorted into one of four houses, and reveal your character gacha-style.

> **Status: in progress, not deployed yet.** The API is built. The frontend covers the quiz and result reveal.

## Features

| Feature | API | UI |
| --- | --- | --- |
| 36-question test with a gacha-style result reveal | ✅ | ✅ |
| 16 original characters across 4 houses (Foxwit, Moonmoth, Wolfward, Swiftwing) | ✅ | ✅ |
| Guest-first: take the test without an account | ✅ | ✅ |
| Google sign-in and claiming a guest result | ✅ | ⏳ |
| Result history with pagination | ✅ | ⏳ |
| Share link and compatibility compare | ✅ | ⏳ |

Question and result text is in Thai.

## Tech stack

- **Backend:** TypeScript, Bun, Hono, Zod + OpenAPI, Drizzle ORM, PostgreSQL, Better Auth, Upstash Redis (optional cache)
- **Frontend:** React 19, vinext, TanStack Query, Tailwind CSS
- **Quality:** Vitest, Biome, dependency-cruiser
- **Planned hosting:** Cloudflare Workers with Neon PostgreSQL

## Architecture

A modular monolith split into three bounded contexts.

```mermaid
flowchart LR
  B[Browser] --> FE[vinext frontend]
  FE -- "/api proxy (same origin)" --> API[Hono API]
  subgraph API_CONTEXTS[Bounded contexts]
    ID[Identity]
    AS[Assessment]
    SH[Sharing]
  end
  API --> ID
  API --> AS
  API --> SH
  SH -- "public interface only" --> AS
  ID --> DB[(PostgreSQL)]
  AS --> DB
  SH --> DB
  AS -. optional .-> R[(Upstash Redis)]
  ID --> G[Google OAuth]
```

Design decisions are recorded in [`docs/adr`](docs/adr) (written mostly in Thai).

### Highlights

- **Idempotent claim:** a guest result is attached to an account inside a transaction, so a retry does not move or duplicate it.
- **Single origin:** the frontend proxies `/api`, so the API does not enable CORS.
- **Enforced boundaries:** dependency-cruiser checks imports between contexts.

## Run locally

You need [Bun](https://bun.sh), Docker, and a Google OAuth client.

```bash
# 1. API (http://127.0.0.1:8787)
cd server
bun install
cp .env.example .env   # fill in BETTER_AUTH_SECRET and the Google client values
bun run db:up
bun run db:setup
bun run dev

# 2. Frontend (in a second terminal, from the repo root)
cd client
bun install
bun run dev
```

Google redirect URI: `http://localhost:8787/api/auth/callback/google`

API docs are served by the dev server; the URL is printed on start.

## Checks

Over 1,000 test cases across the API and frontend. Server tests need the local Postgres (`bun run db:up`).

```bash
cd server && bun run verify   # lint/format, types, dependency rules, tests
cd client && bun run verify   # tests, types
```

## How it was built

A personal project for practising an agentic development workflow. I used Claude for planning, tickets and review, and Claude Code as the coding agent, working test-first. I made the product and design decisions and approved the changes.
