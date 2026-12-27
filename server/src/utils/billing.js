const crypto = require("crypto");

const DAY_MS = 24 * 60 * 60 * 1000;
const TRIAL_DAYS = Math.max(1, Number(process.env.TRIAL_DAYS) || 15);
const PRO_CYCLE_DAYS = 30;
const PRO_PRICE_USD = 4;

// Standard tiered AI limits (requests per minute burst + daily quota).
function getLimits(tier) {
  const num = (env, fallback) => {
    const v = Number(process.env[env]);
    return Number.isFinite(v) && v >= 0 ? Math.floor(v) : fallback;
  };
  if (tier === "pro") {
    return {
      rpm: num("PRO_ASK_RPM", 30),
      daily: num("PRO_ASK_DAILY", 300),
      planRpm: num("PRO_PLAN_RPM", 30),
    };
  }
  if (tier === "trial") {
    return {
      rpm: num("TRIAL_ASK_RPM", 10),
      daily: num("TRIAL_ASK_DAILY", 25),
      planRpm: num("TRIAL_PLAN_RPM", 10),
    };
  }
  return {
    rpm: 0,
    daily: 0,
    planRpm: num("FREE_PLAN_RPM", 5),
  };
}

function utcDateStr(now = Date.now()) {
  return new Date(now).toISOString().slice(0, 10);
}

// Compute effective subscription tier & remaining days for a User document.
// Existing legacy users created before billing shipped receive a fresh 15-day window from createdAt (or now if unset).
function billingSummary(user, now = Date.now()) {
  const proExp = user && user.proExpiresAt ? new Date(user.proExpiresAt).getTime() : 0;
  const createdMs = user && user.createdAt ? new Date(user.createdAt).getTime() : now;
  const trialExp = user && user.trialEndsAt
    ? new Date(user.trialEndsAt).getTime()
    : createdMs + TRIAL_DAYS * DAY_MS;

  const isPro = proExp > now;
  const isTrial = !isPro && trialExp > now;
  const effectiveTier = isPro ? "pro" : isTrial ? "trial" : "free";
  const limits = getLimits(effectiveTier);
  const today = utcDateStr(now);
  const usedToday = user && user.aiUsage && user.aiUsage.date === today ? Number(user.aiUsage.count) || 0 : 0;
  const remainingToday = Math.max(0, limits.daily - usedToday);

  return {
    plan: (user && user.plan) || (isPro ? "pro" : isTrial ? "trial" : "free"),
    effectiveTier,
    aiEnabled: effectiveTier === "pro" || effectiveTier === "trial",
    priceUsd: PRO_PRICE_USD,
    trialDaysTotal: TRIAL_DAYS,
    trialEndsAt: new Date(trialExp).toISOString(),
    trialDaysLeft: isTrial ? Math.max(1, Math.ceil((trialExp - now) / DAY_MS)) : 0,
    proExpiresAt: proExp > 0 ? new Date(proExp).toISOString() : null,
    proDaysLeft: isPro ? Math.max(1, Math.ceil((proExp - now) / DAY_MS)) : 0,
    limits,
    usage: {
      date: today,
      usedToday,
      remainingToday,
    },
    cancelAtPeriodEnd: Boolean(user && user.cancelAtPeriodEnd),
  };
}

// Verify Stripe webhook signature (Stripe-Signature header: t=...,v1=...) without extra SDKs.
function verifyStripeSignature(rawBody, sigHeader, secret, toleranceSec = 300) {
  if (!rawBody || !sigHeader || !secret) return false;
  const parts = Object.fromEntries(
    String(sigHeader)
      .split(",")
      .map((kv) => kv.split("="))
      .filter((pair) => pair.length === 2)
  );
  const timestamp = Number(parts.t);
  const expected = parts.v1;
  if (!Number.isFinite(timestamp) || !expected) return false;
  if (Math.abs(Math.floor(Date.now() / 1000) - timestamp) > toleranceSec) return false;
  const payload = `${timestamp}.${Buffer.isBuffer(rawBody) ? rawBody.toString("utf8") : String(rawBody)}`;
  const computed = crypto.createHmac("sha256", secret).update(payload, "utf8").digest("hex");
  const a = Buffer.from(computed, "hex");
  const b = Buffer.from(expected, "hex");
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function demoBillingAllowed() {
  if (process.env.ALLOW_DEMO_BILLING === "true") return true;
  if (process.env.ALLOW_DEMO_BILLING === "false") return false;
  return !process.env.STRIPE_SECRET_KEY && process.env.NODE_ENV !== "production";
}

module.exports = {
  DAY_MS,
  TRIAL_DAYS,
  PRO_CYCLE_DAYS,
  PRO_PRICE_USD,
  getLimits,
  utcDateStr,
  billingSummary,
  verifyStripeSignature,
  demoBillingAllowed,
};
