const { User } = require("../models");
const { billingSummary, utcDateStr } = require("../utils/billing");
const rateLimit = require("../utils/rateLimit");

// Shared per-user sliding-window burst limiter whose max depends on the user's tier (trial=10/min, pro=30/min).
const askBurstLimit = rateLimit({
  windowMs: 60000,
  max: (req) => {
    const envOverride = Number(process.env.ASK_RATE_LIMIT);
    if (Number.isFinite(envOverride) && envOverride > 0) return Math.floor(envOverride);
    return req.billing ? req.billing.limits.rpm : 10;
  },
});

const planBurstLimit = rateLimit({
  windowMs: 60000,
  max: (req) => {
    const envOverride = Number(process.env.PLAN_RATE_LIMIT);
    if (Number.isFinite(envOverride) && envOverride > 0) return Math.floor(envOverride);
    return req.billing ? req.billing.limits.planRpm : 10;
  },
});

// Loads user billing state onto req.billing. When enforceAi=true, blocks expired trial users (402),
// applies tier-based per-minute burst limiting (429), and checks the persistent daily AI quota (429).
async function checkPlan(req, res, next) {
  try {
    const user = await User.findById(req.userId);
    if (!user) return res.status(401).json({ error: "Account not found" });
    req.billingUser = user;
    req.billing = billingSummary(user);
    return planBurstLimit(req, res, next);
  } catch (e) {
    return next(e);
  }
}

async function requireAiQuota(req, res, next) {
  try {
    const user = await User.findById(req.userId);
    if (!user) return res.status(401).json({ error: "Account not found" });
    const summary = billingSummary(user);
    req.billingUser = user;
    req.billing = summary;

    // 1. Check active 15-day trial or $4/month Pro subscription
    if (!summary.aiEnabled) {
      return res.status(402).json({
        error: "Your 15-day free trial has ended. Subscribe to Pacely Pro ($4/month) to continue using AI answers.",
        code: "SUBSCRIPTION_REQUIRED",
        billing: summary,
      });
    }

    // 2. Per-minute burst limit (10/min Trial, 30/min Pro)
    return askBurstLimit(req, res, async () => {
      try {
        // 3. Persistent daily quota (25/day Trial, 300/day Pro)
        if (summary.usage.usedToday >= summary.limits.daily) {
          const msUntilMidnight = (() => {
            const now = new Date();
            const nextUtc = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1);
            return Math.max(60, Math.ceil((nextUtc - now.getTime()) / 1000));
          })();
          res.set("Retry-After", String(msUntilMidnight));
          return res.status(429).json({
            error: summary.effectiveTier === "trial"
              ? `Daily trial limit reached (${summary.limits.daily}/day). Upgrade to Pro ($4/month) for 300 AI answers per day.`
              : `Daily Pro limit reached (${summary.limits.daily}/day). Your quota resets at midnight UTC.`,
            code: "DAILY_QUOTA_EXCEEDED",
            billing: summary,
          });
        }

        // Attach helper to record 1 AI question only after validation passes.
        req.consumeAiQuota = async () => {
          const today = utcDateStr();
          const current = user.aiUsage && user.aiUsage.date === today ? Number(user.aiUsage.count) || 0 : 0;
          const nextCount = current + 1;
          await User.findByIdAndUpdate(user._id, {
            $set: { "aiUsage.date": today, "aiUsage.count": nextCount },
          });
          if (!res.headersSent) {
            res.set("X-RateLimit-Tier", summary.effectiveTier);
            res.set("X-RateLimit-Limit-Minute", String(summary.limits.rpm));
            res.set("X-RateLimit-Limit-Day", String(summary.limits.daily));
            res.set("X-RateLimit-Remaining-Day", String(Math.max(0, summary.limits.daily - nextCount)));
          }
          return {
            ...summary,
            usage: { date: today, usedToday: nextCount, remainingToday: Math.max(0, summary.limits.daily - nextCount) },
          };
        };

        return next();
      } catch (err) {
        return next(err);
      }
    });
  } catch (e) {
    return next(e);
  }
}

module.exports = { checkPlan, requireAiQuota, askBurstLimit, planBurstLimit };
