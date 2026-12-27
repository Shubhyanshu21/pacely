# Pacely update: fixes and test report

## What was fixed
**Chat routing (client/src/parseChat.mjs, new)**: the calendar/plan/exam logic moved out of Ask.jsx into a pure, tested module.
- "What is recursion / a transaction / on the heap?" no longer returns "Nothing planned for today" (regex matched "on" inside words).
- "Addressing modes", "Set theory", "Booking algorithm" no longer trigger "Which day?" (verb prefix had no word boundary and no date/event check).
- "example" no longer counts as "exam"; "How to prepare for exam tomorrow?" goes to the AI.
- Subject matching: full name, acronym (os, cn) or a distinctive word; generic words (data, computer) never match alone; ties ask "which subject?".
- Dates: impossible dates (31 feb) are rejected, "5 marks"/"3 decks" are not dates, dd/mm, ISO, "in 3 days", "day after tomorrow", leap days handled.
- Times/durations: "7 pmo" and "25:99" are not times, "2 hours 30 minutes" = 150, "in 2 hours" is a start time.
- Event titles keep their full text ("Chapter on Paging") and use the subject's spelling ("DBMS lab").

**Ask page (Ask.jsx, Md.jsx new)**
- Double-clicking "Add to calendar" can't save twice; a failed save can be retried.
- All cited sources are shown (numbered); answers render markdown safely (no HTML injection).
- Only real Q&A is sent to the AI as history (not calendar chatter or errors).
- Chat is saved across reloads (cleared on logout and by "Clear chat"); subjects refresh on window focus; Enter during IME composition no longer sends.

**Server (routes/ai.js, utils/*)**
- Notes answers now use conversation history; short follow-ups borrow the previous question for search.
- Keyword fallback only answers when the passage is genuinely relevant (no more "capital of France" -> deadlock).
- If the AI fails in notes mode the reply says so (`degraded`, `note`).
- Input validation: subject must be an ObjectId string (blocks Mongo operator injection), dates/times/durations validated (400 instead of 500).
- Timezone: client sends its offset; server default "tomorrow" is correct for users ahead of UTC.
- Per-user rate limit (ASK_RATE_LIMIT, PLAN_RATE_LIMIT env vars), 30 s AI timeout, optional AI_MODEL env var.
- Planner: weak topics expire after improvement, all topics are covered (several per day if needed), "Page 7-9" ranges instead of "Page 7", optional examDate.
- Chunks are capped at 900 characters (was unbounded); code fences and `# comments` no longer create fake topics; "Chapter 3: ..." and "3.2 Title" headings recognised.
- Quizzes: answer is blanked everywhere in the sentence, distractors come from the same topic and never from the same sentence, filler words are never blanked, Unicode (Hindi etc.) works, sentence splitting handles "e.g.", "Dr.", "Fig." and "।".

**api.js**: request timeout, friendly network errors, `today=undefined` bug, saved chat wiped on logout/401.

## Contract changes (check your other pages)
- `/ai/ask` sources now have `n`; replies may include `degraded` and `note`.
- `/ai/plan` accepts `tzOffset`, `examDate`; returns `trimmedToExam`; invalid input is a 400.
- `isId()` in ai.js assumes MongoDB ObjectIds (24 hex characters). If your subject ids look different, change that one function.

## Not done (needs files that were not in the zip, or is a bigger feature)
- httpOnly-cookie auth instead of a token in localStorage (needs the auth routes).
- Streaming answers, meaning-based (embedding) search, editing/deleting events by chat.
- Multi-language search: depends on the language setting of your Chunk text index (models were not included).

## Running the tests
    node --test server/test/text.test.js server/test/plan.test.js server/test/ai.test.js
    node --test client/test/parseChat.test.mjs
    # optional browser-level tests: see client/test/ui/README.md
