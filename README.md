# Pacely

An AI study assistant. Upload your notes, ask questions that are answered only from them, take quizzes, and let the chatbot plan your study days. Built with React, Express and MongoDB.

**How it is designed:** see [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for diagrams, the data model, key flows, security and the scaling path. The API is listed in [docs/API.md](docs/API.md).

## Features

- Accounts with email and password, plus optional Google sign-in
- Upload PDF, TXT or MD notes, or paste text, grouped by subject
- Ask questions and get answers with sources, or "not found in your notes"
- Summaries and auto-generated quizzes that track weak topics
- Calendar with exams, plus a chatbot that plans days and asks before saving
- Focus timer, daily goal, streak and a 12-week heatmap

## Run it locally

You need Node.js 20 or newer and a MongoDB database (a free MongoDB Atlas cluster is easiest).

```bash
npm install                 # installs server and client together
cp .env.example .env        # then fill in MONGODB_URI and JWT_SECRET
npm run dev                 # server on :4000, client on http://localhost:5173
npm test
```

On Windows Command Prompt, use `copy` instead of `cp`.

## Run it with Docker

```bash
cp .env.example .env        # set JWT_SECRET (MongoDB is started for you)
docker compose up --build   # http://localhost:4000
```

## Deploy

Pacely deploys as one service, because the server also serves the built React app.

1. Create a free MongoDB Atlas cluster and copy its connection string.
2. Push this folder to GitHub.
3. On Render, create a service from the repo (the included `render.yaml` sets the build and start commands) and set `MONGODB_URI`. Optionally set `GOOGLE_CLIENT_ID` and `ANTHROPIC_API_KEY`.
4. Open the Render URL.

The first request on a free plan can take about 30 seconds while the server wakes up.

## Optional integrations

- **Claude answers:** set `ANTHROPIC_API_KEY`. Without it, answers are the best matching sentences from your notes.
- **Google sign-in:** create an OAuth Web client ID in Google Cloud Console, add your site address (for example `http://localhost:5173` and your live URL) under Authorised JavaScript origins, and set `GOOGLE_CLIENT_ID`.

## Project layout

```
client/   React front end (Vite)
server/   Express API, models, tests
docs/     architecture and API reference
```
