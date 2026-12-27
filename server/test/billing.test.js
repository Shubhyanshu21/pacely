const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("crypto");
const { DAY_MS, billingSummary, verifyStripeSignature } = require("../src/utils/billing");
const { sm2Next } = require("../src/routes/flashcards");

test("billingSummary: new user gets 15-day free trial with 10 rpm / 25 daily limits", () => {
  const now = Date.parse("2026-12-01T12:00:00Z");
  const u = { plan: "trial", trialEndsAt: new Date(now + 15 * DAY_MS), aiUsage: { date: "2026-12-01", count: 4 } };
  const s = billingSummary(u, now);
  assert.equal(s.effectiveTier, "trial");
  assert.equal(s.aiEnabled, true);
  assert.equal(s.trialDaysLeft, 15);
  assert.equal(s.limits.rpm, 10);
  assert.equal(s.limits.daily, 25);
  assert.equal(s.usage.usedToday, 4);
  assert.equal(s.usage.remainingToday, 21);
});

test("billingSummary: expired trial disables AI and shows free tier", () => {
  const now = Date.parse("2026-12-20T12:00:00Z");
  const u = { plan: "trial", trialEndsAt: new Date(now - 1000) };
  const s = billingSummary(u, now);
  assert.equal(s.effectiveTier, "free");
  assert.equal(s.aiEnabled, false);
  assert.equal(s.trialDaysLeft, 0);
  assert.equal(s.limits.daily, 0);
  assert.equal(s.priceUsd, 4);
});

test("billingSummary: active Pro subscription unlocks 30 rpm / 300 daily limits", () => {
  const now = Date.parse("2026-12-20T12:00:00Z");
  const u = { plan: "pro", trialEndsAt: new Date(now - 10 * DAY_MS), proExpiresAt: new Date(now + 30 * DAY_MS), aiUsage: { date: "2026-12-20", count: 50 } };
  const s = billingSummary(u, now);
  assert.equal(s.effectiveTier, "pro");
  assert.equal(s.aiEnabled, true);
  assert.equal(s.proDaysLeft, 30);
  assert.equal(s.limits.rpm, 30);
  assert.equal(s.limits.daily, 300);
  assert.equal(s.usage.remainingToday, 250);
});

test("billingSummary: expired Pro falls back to free tier", () => {
  const now = Date.parse("2027-02-01T12:00:00Z");
  const u = { plan: "pro", trialEndsAt: new Date(now - 45 * DAY_MS), proExpiresAt: new Date(now - 1000) };
  const s = billingSummary(u, now);
  assert.equal(s.effectiveTier, "free");
  assert.equal(s.aiEnabled, false);
});

test("verifyStripeSignature validates genuine HMAC-SHA256 headers and rejects tampering", () => {
  const secret = "whsec_test_secret_123";
  const body = Buffer.from(JSON.stringify({ id: "evt_1", type: "checkout.session.completed" }));
  const ts = Math.floor(Date.now() / 1000);
  const sig = crypto.createHmac("sha256", secret).update(`${ts}.${body.toString("utf8")}`).digest("hex");
  assert.equal(verifyStripeSignature(body, `t=${ts},v1=${sig}`, secret), true);
  assert.equal(verifyStripeSignature(Buffer.from("{}"), `t=${ts},v1=${sig}`, secret), false);
  assert.equal(verifyStripeSignature(body, `t=${ts - 999},v1=${sig}`, secret), false);
});

test("sm2Next schedules intervals cleanly for Again, Good, and Easy", () => {
  const again = sm2Next({ reps: 2, interval: 6, ease: 2.5 }, 0, "2026-12-27");
  assert.equal(again.reps, 0);
  assert.equal(again.interval, 1);
  assert.equal(again.dueDate, "2026-12-28");

  const good1 = sm2Next({ reps: 0, interval: 0, ease: 2.5 }, 2, "2026-12-27");
  assert.equal(good1.reps, 1);
  assert.equal(good1.interval, 1);

  const good2 = sm2Next(good1, 2, "2026-12-28");
  assert.equal(good2.reps, 2);
  assert.equal(good2.interval, 6);
  assert.equal(good2.dueDate, "2027-01-03");

  const easy = sm2Next({ reps: 0, interval: 0, ease: 2.5 }, 3, "2026-12-27");
  assert.ok(easy.interval >= 2);
});
