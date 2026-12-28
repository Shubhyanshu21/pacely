// Smoke tests that do not need MongoDB: validation and auth guards run before any database call.
process.env.JWT_SECRET = "x".repeat(40);
const test = require("node:test");
const assert = require("node:assert");
const app = require("../src/app");
const jwt = require("jsonwebtoken");

let server, base;
test.before(() => { server = app.listen(0); base = `http://127.0.0.1:${server.address().port}`; });
test.after(() => server.close());

test("health check", async () => { assert.strictEqual((await fetch(base + "/api/health")).status, 200); });
test("protected routes reject missing tokens", async () => { assert.strictEqual((await fetch(base + "/api/events")).status, 401); });
test("register rejects short passwords", async () => {
  const r = await fetch(base + "/api/auth/register", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: "A", email: "a@b.co", password: "short" }) });
  assert.strictEqual(r.status, 400);
});
test("unknown routes return 404", async () => { assert.strictEqual((await fetch(base + "/api/nope")).status, 404); });
test("google sign-in reports when it is not configured", async () => {
  const cfg = await fetch(base + "/api/auth/config");
  assert.strictEqual(cfg.status, 200);
  const cfgBody = await cfg.json();
  assert.strictEqual(typeof cfgBody.googleClientId, "string");
  const r = await fetch(base + "/api/auth/google", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ credential: "x" }) });
  assert.strictEqual(r.status, 501);
});

// Regression test: a signed-in request must actually reach the data routes (not a 404).
test("authenticated requests reach the data routes", async () => {
  const token = jwt.sign({ sub: "000000000000000000000001" }, process.env.JWT_SECRET);
  const r = await fetch(base + "/api/documents/upload", { method: "POST", headers: { Authorization: `Bearer ${token}` } });
  assert.strictEqual(r.status, 400); // "Attach a file": proves the route matched before any database call
});
test("subject name validation and subject id checks reject bad input", async () => {
  const token = jwt.sign({ sub: "000000000000000000000001" }, process.env.JWT_SECRET);
  const auth = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
  const r1 = await fetch(base + "/api/subjects", { method: "POST", headers: auth, body: JSON.stringify({ name: "   " }) });
  assert.strictEqual(r1.status, 400);
  const r2 = await fetch(base + "/api/quizzes/generate", { method: "POST", headers: auth, body: JSON.stringify({ subject: "bad-id" }) });
  assert.strictEqual(r2.status, 400);
});
test("missing JSON bodies, NoSQL operators, and invalid dates/times return 400 (not 500)", async () => {
  const token = jwt.sign({ sub: "000000000000000000000001" }, process.env.JWT_SECRET);
  const auth = { Authorization: `Bearer ${token}` };
  const jsonAuth = { ...auth, "Content-Type": "application/json" };
  assert.strictEqual((await fetch(base + "/api/events/bulk", { method: "POST", headers: auth })).status, 400);
  assert.strictEqual((await fetch(base + "/api/documents/text", { method: "POST", headers: auth })).status, 400);
  assert.strictEqual((await fetch(base + "/api/documents/pages", { method: "POST", headers: auth })).status, 400);
  assert.strictEqual((await fetch(base + "/api/documents/pages", { method: "POST", headers: jsonAuth, body: JSON.stringify({ subject: { $ne: null }, pages: ["x"] }) })).status, 400);
  assert.strictEqual((await fetch(base + "/api/documents/not-an-id/pages", { method: "POST", headers: jsonAuth, body: JSON.stringify({ pages: [{ page: 1, text: "x" }] }) })).status, 400);
  assert.strictEqual((await fetch(base + "/api/sessions", { method: "POST", headers: auth })).status, 400);
  assert.strictEqual((await fetch(base + "/api/documents/text", { method: "POST", headers: jsonAuth, body: JSON.stringify({ subject: { $ne: null }, text: "x" }) })).status, 400);
  assert.strictEqual((await fetch(base + "/api/documents?subject=not-an-id", { headers: auth })).status, 400);
  assert.strictEqual((await fetch(base + "/api/events?from=not-a-date", { headers: auth })).status, 400);
  assert.strictEqual((await fetch(base + "/api/events", { method: "POST", headers: jsonAuth, body: JSON.stringify({ title: "X", date: "2026-02-31" }) })).status, 400);
  assert.strictEqual((await fetch(base + "/api/events", { method: "POST", headers: jsonAuth, body: JSON.stringify({ title: "X", date: "2026-12-20", time: "25:99" }) })).status, 400);
  assert.strictEqual((await fetch(base + "/api/auth/register", { method: "POST", headers: jsonAuth, body: "{" })).status, 400);
});
