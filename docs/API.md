# API reference

Base URL: `/api`. Every route except register, login, Google sign-in, `/billing/webhook`, and `/health` needs `Authorization: Bearer <token>`. Errors look like `{ "error": "message" }`.

| Method and path | Purpose |
|---|---|
| `POST /auth/register` | `{ name, email, password }` creates an account with a 15-day AI free trial, returns `{ token, user }` |
| `POST /auth/login` | `{ email, password }` returns `{ token, user }` |
| `POST /auth/google` | `{ credential }` from Google Identity Services, returns `{ token, user }` |
| `GET /auth/me`, `PATCH /auth/me`, `DELETE /auth/me` | Read/update profile (name, goalMinutes, course, semester), or delete the account and all data |
| `POST /auth/password` | `{ currentPassword, newPassword }` sets or updates the password |
| `GET /billing/status` | Returns current tier (`trial`, `pro`, `free`), days left, daily/minute AI limits, and usage today |
| `POST /billing/checkout` | Creates a `$4/month` Stripe Checkout session (when `STRIPE_SECRET_KEY` is configured) |
| `POST /billing/activate-demo` | Activates 30-day sandbox Pro in dev/test mode when Stripe is not configured |
| `POST /billing/cancel` | Cancels auto-renewal (or ends sandbox Pro with `{ immediate: true }`) |
| `POST /billing/webhook` | Stripe webhook endpoint (`checkout.session.completed`, `invoice.paid`, `customer.subscription.deleted`) |
| `GET /subjects`, `POST /subjects`, `PATCH /subjects/:id`, `DELETE /subjects/:id` | Create, rename/recolor, list, or delete subjects |
| `GET /documents`, `GET /documents/:id`, `DELETE /documents/:id` | List, preview full chunks, or delete notes |
| `POST /documents/upload` | Multipart form: `subject`, `file` (PDF with magic-byte check, TXT or MD, up to 10 MB) |
| `POST /documents/text` | `{ subject, name, text }` saves pasted notes |
| `GET /documents/:id/summary` | One key sentence per topic |
| `POST /ai/ask` | `{ question, subject?, mode?, history? }` returns `{ answer, sources, from, billing }`. Returns `402` after trial ends, `429` on burst/daily quota |
| `POST /ai/ask/stream` | Same as `/ai/ask`, streaming Server-Sent Events (`delta` chunks + `done` metadata) |
| `POST /ai/plan` | `{ subject, days, time?, startDate?, examDate?, tzOffset? }` returns proposed events. Saves nothing |
| `GET /events?from=&to=`, `GET /events/export.ics` | List events in a date range, or export all events as an `.ics` calendar file |
| `POST /events`, `PATCH /events/:id`, `DELETE /events/:id` | Create, update or delete a task or exam |
| `POST /events/bulk` | `{ events: [...] }` saves a confirmed plan |
| `POST /sessions` | `{ subject?, seconds, date? }` logs focus time |
| `GET /stats?today=YYYY-MM-DD` | Daily minutes (84 days), streak, today's total, minutes per subject this week |
| `GET /flashcards?subject=&due=1`, `GET /flashcards/due` | List flashcards or get due-today count |
| `POST /flashcards`, `POST /flashcards/generate`, `POST /flashcards/:id/review`, `DELETE /flashcards/:id` | Manage and review SM-2 spaced repetition flashcards (`rating`: `0..3`) |
| `POST /quizzes/generate` | `{ subject, count }` returns fill-in-the-blank multiple choice questions |
| `POST /quizzes` | `{ subject, score, total, weak }` saves a result (`score <= total`) |
| `GET /quizzes/summary` | Average score and graduated weak topics per subject |
| `GET /health` | Liveness check |
