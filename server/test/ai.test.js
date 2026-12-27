// Integration tests for routes/ai.js. The database models, auth middleware and the Claude SDK are replaced with in-memory
// stand-ins, so no MongoDB or API key is needed. Requires `express` (already a dependency of the server).
const test = require("node:test");
const assert = require("node:assert");
const Module = require("module");
let express; try { express = require("express"); } catch { /* handled below */ }

const S1 = "a".repeat(24), UNKNOWN = "b".repeat(24);
const state = { chunks: [], quizzes: [], aiMode: "ok", aiCalls: [], filter: null, user: null };
const STOPW = new Set("a an the is are was of and or to in on what how why does do for from that this which can".split(" "));
const chain = (arr) => ({ sort() { return this; }, limit() { return this; }, lean() { return Promise.resolve(arr); } });
const models = {
  User: {
    async findById() { return state.user; },
    async findByIdAndUpdate(_id, upd) {
      if (state.user && upd && upd.$set) {
        state.user.aiUsage = { date: upd.$set["aiUsage.date"], count: upd.$set["aiUsage.count"] };
      }
      return state.user;
    },
  },
  Chunk: {
    find(filter) {
      state.filter = filter;
      const terms = String(filter.$text.$search).toLowerCase().replace(/[^a-z0-9 ]/g, " ").split(/\s+/).filter((w) => w && !STOPW.has(w));
      return chain(state.chunks.filter((c) => c.user === filter.user && (!filter.subject || c.subject === filter.subject) && terms.some((x) => c.text.toLowerCase().includes(x))));
    },
    async distinct(f, q) { return [...new Set(state.chunks.filter((c) => c.user === q.user && c.subject === q.subject).map((c) => c[f]))]; },
  },
  Subject: { async findOne(q) { return q._id === S1 ? { _id: S1, name: "Operating Systems" } : null; } },
  Quiz: { find() { return chain(state.quizzes); } },
};
class FakeAnthropic {
  constructor() {
    this.messages = { create: async (args) => {
      state.aiCalls.push(args);
      if (state.aiMode === "fail") { const e = new Error("401 invalid x-api-key"); e.status = 401; throw e; }
      if (state.aiMode === "empty") return { content: [] };
      if (state.aiMode === "sentinel" && /Sources:/.test(args.messages.at(-1).content)) return { content: [{ type: "text", text: "NOT_IN_NOTES" }] };
      if (state.aiMode === "cite2") return { content: [{ type: "text", text: "Answer using [2] only." }] };
      return { content: [{ type: "text", text: "FAKE-ANSWER" }] };
    } };
  }
}
const origLoad = Module._load;
Module._load = function (request, ...rest) {
  if (request === "../models") return models;
  if (request === "../middleware/auth") return { requireAuth: (req, _res, next) => { req.userId = "u1"; next(); }, wrap: (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next) };
  if (request === "@anthropic-ai/sdk") return FakeAnthropic;
  return origLoad.call(this, request, ...rest);
};

const reset = () => {
  state.chunks = [
    { user: "u1", subject: S1, docName: "os.pdf", topic: "Deadlock", page: 2, text: "A deadlock occurs when processes wait forever for resources held by each other. The capital of this idea is circular wait." },
    { user: "u1", subject: S1, docName: "os.pdf", topic: "Paging", page: 5, text: "Paging divides memory into fixed frames. Page tables map logical pages to frames." },
    { user: "u1", subject: S1, docName: "os.pdf", topic: "Page 7", page: 7, text: "Scheduling policies decide which process runs next on the CPU." },
  ];
  state.quizzes = [{ weak: ["Paging"], score: 3, total: 5 }];
  state.user = { _id: "u1", plan: "trial", trialEndsAt: new Date(Date.now() + 15 * 864e5), aiUsage: { date: "", count: 0 } };
  state.aiMode = "ok"; state.aiCalls = []; state.filter = null;
  process.env.ANTHROPIC_API_KEY = "sk-fake";
  delete process.env.GEMINI_API_KEY;
  process.env.ASK_RATE_LIMIT = "1000";
  process.env.PLAN_RATE_LIMIT = "1000";
};

let server, base;
const post = async (path, body) => { state.aiCalls = []; const r = await fetch(base + path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }); return { status: r.status, body: await r.json(), headers: r.headers }; };
const opts = { skip: !express && "express is not installed" };

test.before(async () => {
  if (!express) return;
  reset();
  const app = express(); app.use(express.json());
  app.use("/ai", require("../src/routes/ai"));
  app.use((err, _req, res, _next) => res.status(500).json({ error: String(err.message) }));
  await new Promise((r) => { server = app.listen(0, r); });
  base = `http://127.0.0.1:${server.address().port}`;
});
test.after(() => { server && server.close(); Module._load = origLoad; });
test.beforeEach(() => reset());

test("ask: validates input (empty, non-string, bad subject, injected operator)", opts, async () => {
  assert.strictEqual((await post("/ai/ask", { question: "   " })).status, 400);
  assert.strictEqual((await post("/ai/ask", {})).status, 400);
  assert.strictEqual((await post("/ai/ask", { question: { $ne: 1 } })).status, 400);
  assert.strictEqual((await post("/ai/ask", { question: "deadlock", subject: { $ne: null } })).status, 400);
  assert.strictEqual((await post("/ai/ask", { question: "deadlock", subject: "s1" })).status, 400);
  assert.strictEqual(state.filter, null, "a bad subject must never reach the database query");
  assert.strictEqual((await post("/ai/ask", { question: "deadlock", subject: S1 })).status, 200);
});
test("ask: answers from notes with cited sources only", opts, async () => {
  state.aiMode = "cite2";
  const r = await post("/ai/ask", { question: "paging process" }); // matches 3 passages; the model cites only [2]
  assert.strictEqual(r.body.from, "notes");
  assert.deepStrictEqual(r.body.sources.map((s) => s.n), [2]);
  state.aiMode = "ok"; // no citation in the answer -> every retrieved passage is listed
  assert.deepStrictEqual((await post("/ai/ask", { question: "paging process" })).body.sources.map((s) => s.n), [1, 2, 3]);
  // a citation that doesn't exist is ignored
  state.aiMode = "cite2";
  assert.deepStrictEqual((await post("/ai/ask", { question: "paging" })).body.sources.map((s) => s.n), [1]);
  assert.ok(r.body.sources[0].document && r.body.sources[0].topic);
});
test("ask: notes answers receive the conversation history, and follow-ups search with the previous question", opts, async () => {
  const history = [{ role: "user", text: "What is a deadlock?" }, { role: "assistant", text: "Processes waiting forever." }];
  await post("/ai/ask", { question: "and why does it happen?", history });
  assert.deepStrictEqual(state.aiCalls[0].messages.map((m) => m.role), ["user", "assistant", "user"]);
  assert.ok(state.aiCalls[0].messages[2].content.startsWith("Sources:"));
  assert.ok(state.filter.$text.$search.includes("deadlock"), "follow-up should borrow the previous question for search");
});
test("ask: no API key -> only genuinely relevant passages are returned (no 'capital of France' nonsense)", opts, async () => {
  delete process.env.ANTHROPIC_API_KEY;
  const good = await post("/ai/ask", { question: "What is a deadlock?" });
  assert.strictEqual(good.body.from, "notes"); assert.ok(good.body.answer.startsWith("A deadlock occurs"));
  const topicHit = await post("/ai/ask", { question: "Explain paging from my notes" });
  assert.strictEqual(topicHit.body.from, "notes"); assert.ok(topicHit.body.answer.includes("Paging divides memory"));
  const off = await post("/ai/ask", { question: "What is the capital of France?" });
  assert.strictEqual(off.body.from, "none"); assert.deepStrictEqual(off.body.sources, []);
  assert.strictEqual((await post("/ai/ask", { question: "Explain quantum entanglement" })).body.from, "none");
});
test("ask: NOT_IN_NOTES falls back to general in auto mode, to 'not found' in notes mode", opts, async () => {
  state.aiMode = "sentinel";
  assert.strictEqual((await post("/ai/ask", { question: "What is a deadlock?" })).body.from, "general");
  assert.strictEqual((await post("/ai/ask", { question: "What is a deadlock?", mode: "notes" })).body.from, "none");
});
test("ask: when the AI fails, notes mode is honest about the downgrade; general mode says AI is down", opts, async () => {
  const realErr = console.error; console.error = () => {};
  try {
    state.aiMode = "fail";
    const n = await post("/ai/ask", { question: "What is a deadlock?", mode: "notes" });
    assert.strictEqual(n.body.degraded, true); assert.ok(n.body.note); assert.strictEqual(n.body.from, "notes");
    assert.ok(/AI helper/.test((await post("/ai/ask", { question: "hello", mode: "general" })).body.answer));
    state.aiMode = "empty";
    assert.strictEqual((await post("/ai/ask", { question: "What is a deadlock?" })).body.degraded, true);
  } finally { console.error = realErr; }
});
test("ask: rate limit returns 429 with Retry-After", opts, async () => {
  const rl = require("../src/utils/rateLimit")({ windowMs: 60000, max: 2, key: () => "k" });
  const res = () => { const r = { code: 200, headers: {}, set(k, v) { r.headers[k] = v; }, status(c) { r.code = c; return r; }, json() { return r; } }; return r; };
  const seen = []; for (let i = 0; i < 3; i++) { const r = res(); rl({}, r, () => seen.push("next")); seen.push(r.code); }
  assert.deepStrictEqual(seen, ["next", 200, "next", 200, 429]);
});

test("plan: validates bad dates/times/durations instead of crashing", opts, async () => {
  for (const bad of [{ startDate: "tomorrow" }, { startDate: "2026-02-31" }, { time: "banana" }, { time: "25:00" }, { duration: -5 }, { duration: 9999 }, { duration: "x" }, { examDate: "soon" }]) {
    const r = await post("/ai/plan", { subject: S1, days: 3, ...bad });
    assert.strictEqual(r.status, 400, JSON.stringify(bad));
  }
  assert.strictEqual((await post("/ai/plan", { subject: "nope", days: 3 })).status, 400);
  assert.strictEqual((await post("/ai/plan", { subject: { $ne: null } })).status, 400);
  assert.strictEqual((await post("/ai/plan", { subject: UNKNOWN, days: 3 })).status, 404);
});
test("plan: builds a weak-first plan, caps days at 30, uses client timezone for the default start", opts, async () => {
  const r = await post("/ai/plan", { subject: S1, days: 5, startDate: "2026-12-19" });
  assert.strictEqual(r.status, 200);
  assert.deepStrictEqual(r.body.weakFirst, ["Paging"]);
  assert.strictEqual(r.body.events[0].title, "Revise Paging");
  assert.strictEqual(r.body.events.at(-1).title, "Mock quiz: Operating Systems");
  assert.strictEqual((await post("/ai/plan", { subject: S1, days: 999, startDate: "2026-12-19" })).body.events.length, 30);
  const real = Date.now; Date.now = () => Date.parse("2026-12-18T20:00:00Z");
  try {
    assert.strictEqual((await post("/ai/plan", { subject: S1, days: 1, tzOffset: -330 })).body.events[0].date, "2026-12-20"); // 19th in IST, so tomorrow is the 20th
    assert.strictEqual((await post("/ai/plan", { subject: S1, days: 1 })).body.events[0].date, "2026-12-19");
  } finally { Date.now = real; }
});
test("plan: exam date shortens the plan and must be after the start", opts, async () => {
  const r = await post("/ai/plan", { subject: S1, days: 7, startDate: "2026-12-19", examDate: "2026-12-22" });
  assert.strictEqual(r.body.events.length, 3); assert.strictEqual(r.body.trimmedToExam, true);
  assert.strictEqual((await post("/ai/plan", { subject: S1, days: 7, startDate: "2026-12-19", examDate: "2026-12-19" })).status, 400);
  assert.strictEqual((await post("/ai/plan", { subject: S1, days: 0, startDate: "2026-12-19" })).status, 400);
  assert.strictEqual((await post("/ai/plan", { subject: S1, days: -3, startDate: "2026-12-19" })).status, 400);
});
test("ask: blocks expired 15-day trial with 402 and enforces daily quota with 429", opts, async () => {
  state.user.trialEndsAt = new Date(Date.now() - 1000);
  const exp = await post("/ai/ask", { question: "What is a deadlock?" });
  assert.strictEqual(exp.status, 402);
  assert.strictEqual(exp.body.code, "SUBSCRIPTION_REQUIRED");

  // Active trial at 25/25 daily limit returns 429
  const today = new Date().toISOString().slice(0, 10);
  state.user.trialEndsAt = new Date(Date.now() + 10 * 864e5);
  state.user.aiUsage = { date: today, count: 25 };
  const lim = await post("/ai/ask", { question: "What is a deadlock?" });
  assert.strictEqual(lim.status, 429);
  assert.strictEqual(lim.body.code, "DAILY_QUOTA_EXCEEDED");

  // Active $4/mo Pro user with 25 used today is allowed (300/day limit)
  state.user.plan = "pro";
  state.user.proExpiresAt = new Date(Date.now() + 30 * 864e5);
  const pro = await post("/ai/ask", { question: "What is a deadlock?" });
  assert.strictEqual(pro.status, 200);
  assert.strictEqual(pro.body.billing.effectiveTier, "pro");
  assert.strictEqual(pro.body.billing.usage.usedToday, 26);
});
