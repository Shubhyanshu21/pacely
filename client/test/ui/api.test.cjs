const { JSDOM } = require("jsdom");
const dom = new JSDOM("", { url: "http://localhost/" });
global.window = dom.window; global.localStorage = dom.window.localStorage;
const test = require("node:test"); const assert = require("node:assert/strict");
let fetchImpl, seen = [];
global.fetch = (url, opts) => { seen.push({ url, opts }); return fetchImpl(url, opts); };
const json = (status, body) => Promise.resolve({ ok: status < 400, status, json: async () => body });
const load = () => { delete require.cache[require.resolve("./.build/api.bundle.cjs")]; return require("./.build/api.bundle.cjs"); };
const fresh = () => { seen = []; localStorage.clear(); };

test("stats() never sends 'today=undefined'", async () => {
  fresh(); fetchImpl = () => json(200, {}); const { api } = load();
  await api.stats(); assert.equal(seen[0].url, "/api/stats?"); await api.stats("2026-12-18"); assert.equal(seen[1].url, "/api/stats?today=2026-12-18");
  await api.events("2026-12-01", "2026-12-31"); assert.equal(seen[2].url, "/api/events?from=2026-12-01&to=2026-12-31");
});
test("network failure gives a friendly message", async () => {
  fresh(); fetchImpl = () => Promise.reject(new TypeError("Failed to fetch")); const { api } = load();
  await assert.rejects(api.subjects(), /Can't reach the server/);
});
test("a hung request is aborted instead of waiting forever", async () => {
  fresh(); const realSet = global.setTimeout; let fired = false;
  global.setTimeout = (fn, ms) => { if (ms === 60000) { fired = true; return realSet(fn, 5); } return realSet(fn, ms); };
  fetchImpl = (url, opts) => new Promise((_, rej) => opts.signal.addEventListener("abort", () => { const e = new Error("aborted"); e.name = "AbortError"; rej(e); }));
  const { api } = load();
  try { await assert.rejects(api.subjects(), /took too long/); assert.ok(fired); } finally { global.setTimeout = realSet; }
});
test("uploads get a longer timeout than normal calls", async () => {
  fresh(); const realSet = global.setTimeout; const used = [];
  global.setTimeout = (fn, ms) => { used.push(ms); return realSet(fn, ms); };
  global.FormData = dom.window.FormData; fetchImpl = () => json(200, {}); const { api } = load();
  try { await api.uploadFile("s1", new dom.window.Blob(["x"])); await api.subjects(); } finally { global.setTimeout = realSet; }
  assert.deepEqual(used.filter((m) => m >= 60000), [180000, 60000]);
  assert.equal(seen[0].opts.headers["Content-Type"], undefined, "multipart upload must not force a JSON content-type");
});
test("server errors: message from server is shown; HTML error pages get a status-based message", async () => {
  fresh(); const { api } = load();
  fetchImpl = () => json(429, { error: "You are sending requests too quickly. Please wait a moment and try again." }); await assert.rejects(api.ask("q"), /too quickly/);
  fetchImpl = () => Promise.resolve({ ok: false, status: 502, json: async () => { throw new Error("not json"); } }); await assert.rejects(api.ask("q"), /Request failed \(502\)/);
});
test("401 with a token logs out and wipes the saved chat; 401 on login does not", async () => {
  fresh(); localStorage.setItem("pacely_token", "tok"); localStorage.setItem("pacely_chat", "[]");
  let logoutEvents = 0; global.window.addEventListener("pacely:logout", () => logoutEvents++); global.window.Event = dom.window.Event;
  global.Event = dom.window.Event; global.window.dispatchEvent = dom.window.dispatchEvent.bind(dom.window);
  const { api, hasToken } = load(); assert.ok(hasToken());
  fetchImpl = () => json(401, { error: "Wrong password" }); await assert.rejects(api.login("a@b.c", "x"), /Wrong password/);
  assert.ok(hasToken(), "failed login must not log the user out"); assert.equal(logoutEvents, 0);
  fetchImpl = () => json(401, { error: "Token expired" }); await assert.rejects(api.me(), /Token expired/);
  assert.ok(!hasToken()); assert.equal(localStorage.getItem("pacely_token"), null); assert.equal(localStorage.getItem("pacely_chat"), null, "previous user's chat must not stay on the machine"); assert.equal(logoutEvents, 1);
});
test("logout() wipes token and chat; token is sent as a Bearer header", async () => {
  fresh(); localStorage.setItem("pacely_token", "tok"); localStorage.setItem("pacely_chat", "[1]"); fetchImpl = () => json(200, {}); const { api, hasToken } = load();
  await api.me(); assert.equal(seen[0].opts.headers.Authorization, "Bearer tok");
  api.logout(); assert.ok(!hasToken()); assert.equal(localStorage.getItem("pacely_chat"), null);
});
test("proposePlan sends the browser's timezone offset and the optional exam date", async () => {
  fresh(); fetchImpl = () => json(200, { events: [] }); const { api } = load();
  await api.proposePlan("s1", 5, "18:00", "2026-12-19", { examDate: "2026-12-30" });
  const b = JSON.parse(seen[0].opts.body); assert.equal(b.examDate, "2026-12-30"); assert.equal(typeof b.tzOffset, "number"); assert.equal(b.subject, "s1");
});
