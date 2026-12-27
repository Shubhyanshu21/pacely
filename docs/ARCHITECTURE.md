# Pacely system design

Pacely is a study assistant: students upload notes, ask questions that are answered only from those notes, take quizzes, and plan study days. This document explains how it is built and why.

## 1. System overview

One deployable unit: the Express server exposes the JSON API and also serves the built React app.

```mermaid
flowchart LR
  U["Student's browser<br/>React single-page app"]
  subgraph Pacely["Pacely server (Node.js + Express)"]
    S["Static files<br/>client/dist"]
    A["REST API<br/>/api/*"]
  end
  DB[("MongoDB<br/>users, notes, plans, progress")]
  G["Google<br/>verifies sign-in tokens"]
  C["Claude API<br/>optional, writes answers"]

  U -- "loads the app" --> S
  U -- "JSON + JWT" --> A
  A --> DB
  A -- "verify ID token" --> G
  A -- "question + retrieved passages" --> C
```

| Layer | Technology | Responsibility |
|---|---|---|
| Client | React, Vite | UI, chat command parsing, calls the API |
| API | Express | Auth, validation, business rules, file parsing |
| Data | MongoDB, Mongoose | Persistence, text search over notes |
| External | Google OAuth, Claude API | Identity, optional natural-language answers |

## 2. Backend layers

```mermaid
flowchart TB
  R["Routes<br/>auth, data, ai"] --> M["Middleware<br/>JWT check, rate limit, error handler"]
  R --> U["Utils<br/>chunking, quiz generator, dates"]
  R --> MO["Models (Mongoose)"]
  MO --> DB[("MongoDB")]
```

- **Routes** are thin: validate input, call models and utils, return JSON.
- **Middleware** keeps cross-cutting rules in one place (authentication, rate limits, consistent errors).
- **Utils** hold pure functions with no database access, which makes them easy to unit test.

## 3. Data model

```mermaid
erDiagram
  USER ||--o{ SUBJECT : owns
  SUBJECT ||--o{ DOCUMENT : contains
  DOCUMENT ||--o{ CHUNK : "split into"
  USER ||--o{ EVENT : plans
  SUBJECT ||--o{ EVENT : "tagged with"
  USER ||--o{ STUDYSESSION : logs
  SUBJECT ||--o{ QUIZ : "tested by"
```

| Collection | Key fields | Notes |
|---|---|---|
| User | email (unique), password hash or googleId, goalMinutes | Google-only accounts have no password |
| Subject | user, name, color | Deleting a subject deletes its documents, chunks and quizzes |
| Document | user, subject, name, chunkCount | One uploaded file or pasted note |
| Chunk | user, subject, document, topic, page, text | About 900 characters each. Text index on `text` and `topic` |
| Event | user, subject, title, date, time, duration, done, exam | Dates are `YYYY-MM-DD` strings so there are no timezone surprises |
| StudySession | user, subject, date, seconds | Written by the focus timer |
| Quiz | user, subject, score, total, weak[] | Weak topics feed the planner |

Every document carries `user`, and every query filters by it. A student can never read another student's data.

## 4. Key flows

### Ask a question about your notes

```mermaid
sequenceDiagram
  participant B as Browser
  participant A as API
  participant D as MongoDB
  participant C as Claude (optional)
  B->>A: POST /api/ai/ask {question, subject}
  A->>A: check JWT, rate limit
  A->>D: text search on chunks (this user only)
  D-->>A: top 4 passages with scores
  alt nothing found
    A-->>B: "not found in your notes"
  else API key configured
    A->>C: passages as data + question
    C-->>A: answer with citations
    A-->>B: answer + sources
  else no API key
    A-->>B: best matching sentences + source
  end
```

The model is told to use only the supplied passages and to treat them as study material, never as instructions. This limits both hallucination and prompt injection from uploaded files.

### Plan study days with confirmation

```mermaid
sequenceDiagram
  participant B as Browser
  participant A as API
  participant D as MongoDB
  B->>A: POST /api/ai/plan {subject, days}
  A->>D: read topics and recent quiz weak topics
  A-->>B: proposed events (nothing saved)
  B->>B: show plan, student presses "Add to calendar"
  B->>A: POST /api/events/bulk {events}
  A->>D: insert events
```

Proposing and saving are separate calls, so the assistant can never change a calendar without the student's approval.

### Sign-in

1. Email and password: bcrypt hash check, then a signed JWT valid for 7 days.
2. Google: the browser gets an ID token from Google. The server verifies it with Google, then finds or creates the user (linking by verified email).
3. The client stores the JWT and sends `Authorization: Bearer <token>`. A 401 response signs the student out automatically.

## 5. Design decisions

| Decision | Reason | Trade-off |
|---|---|---|
| Single deployable (API serves the React build) | One service, no CORS, simple hosting | Front end and API scale together |
| MongoDB text index for retrieval | No extra infrastructure, citations come for free (file, topic, page) | Keyword based, not semantic. See the scaling path |
| Notes stored as chunks | Small passages give precise citations and cheap prompts | Re-upload needed to change chunking |
| Propose, then confirm, for AI-made plans | Student stays in control | One extra request |
| Dates as strings | Calendar days do not shift with timezones | Client sends its local "today" for stats |
| Stateless JWT auth | Easy to scale horizontally | Tokens cannot be revoked before they expire |

## 6. Security

- Passwords hashed with bcrypt (cost 12). Login errors never reveal whether an email exists.
- Per-user data isolation on every query. IDs from the client are always combined with the signed-in user.
- Helmet security headers with a strict Content Security Policy (Google sign-in is the only external script).
- Rate limits on auth, AI and data routes. Request body and upload size limits. Only PDF, TXT and MD accepted.
- Server refuses to start without a strong `JWT_SECRET`.
- Account deletion removes the user and all their data.

## 7. Scaling path

| When | Change |
|---|---|
| Answers need to understand meaning, not just keywords | Store embeddings per chunk and use MongoDB Atlas Vector Search |
| Large PDFs slow uploads down | Process files in a background queue (BullMQ and Redis) and show progress |
| Heavy read traffic | Cache stats and summaries in Redis |
| Front end and API need separate scaling | Host `client/dist` on a CDN and set `VITE_API_URL` plus `CLIENT_URL` |
| Many users on one MongoDB | Add indexes per query pattern, then shard or upgrade the cluster |
| Real-time features (study groups) | Add WebSockets or server-sent events |

## 8. Folder structure

```
pacely/
├── client/                React + Vite front end
│   └── src/
│       ├── api.js         every backend call in one place
│       ├── pages/         Home, Auth, Today, Materials, Ask, Quiz, Calendar
│       └── styles.css     design system (light and dark)
├── server/                Express API
│   ├── server.js          starts the app
│   ├── src/app.js         middleware, routes, serves client/dist
│   ├── src/routes/        auth.js, data.js, ai.js
│   ├── src/models/        Mongoose schemas
│   ├── src/middleware/    auth and async error handling
│   ├── src/utils/text.js  chunking, quiz generation, dates
│   └── test/              unit and smoke tests
├── docs/                  this file and the API reference
├── Dockerfile, docker-compose.yml, render.yaml
└── .env.example           one config file for everything
```
