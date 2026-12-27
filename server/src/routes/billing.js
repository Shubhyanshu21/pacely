const router = require("express").Router();
const { User } = require("../models");
const { requireAuth, wrap } = require("../middleware/auth");
const {
  DAY_MS,
  PRO_CYCLE_DAYS,
  PRO_PRICE_USD,
  billingSummary,
  verifyStripeSignature,
  demoBillingAllowed,
} = require("../utils/billing");

const STRIPE_API = "https://api.stripe.com/v1";

function stripeConfigured() {
  return Boolean(process.env.STRIPE_SECRET_KEY);
}

// Helper to call Stripe REST API without installing a large SDK.
async function stripePost(path, params) {
  const res = await fetch(`${STRIPE_API}${path}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.STRIPE_SECRET_KEY}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams(params).toString(),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data?.error?.message || `Stripe HTTP ${res.status}`);
    err.status = 502;
    throw err;
  }
  return data;
}

// Activate or extend a user's Pro subscription by 30 days.
async function grantProMonth(userId, extra = {}) {
  const user = await User.findById(userId);
  if (!user) return null;
  const base = user.proExpiresAt && user.proExpiresAt.getTime() > Date.now()
    ? user.proExpiresAt.getTime()
    : Date.now();
  user.plan = "pro";
  user.proExpiresAt = new Date(base + PRO_CYCLE_DAYS * DAY_MS);
  user.cancelAtPeriodEnd = false;
  if (extra.customerId) user.billingCustomerId = extra.customerId;
  if (extra.subscriptionId) user.billingSubscriptionId = extra.subscriptionId;
  await user.save();
  return user;
}

// GET /api/billing/status — current plan, trial countdown, AI limits, usage today
router.get("/status", requireAuth, wrap(async (req, res) => {
  const user = await User.findById(req.userId);
  if (!user) return res.status(401).json({ error: "Account not found" });
  res.json({
    ...billingSummary(user),
    stripeConfigured: stripeConfigured(),
    demoBillingEnabled: demoBillingAllowed(),
  });
}));

// POST /api/billing/checkout — starts a real $4/month Stripe Checkout session if configured
router.post("/checkout", requireAuth, wrap(async (req, res) => {
  const user = await User.findById(req.userId);
  if (!user) return res.status(401).json({ error: "Account not found" });
  if (!stripeConfigured()) {
    return res.status(501).json({
      error: "Stripe checkout is not configured on this server yet.",
      demoBillingEnabled: demoBillingAllowed(),
    });
  }
  const origin = (process.env.CLIENT_URL || "http://localhost:4000").split(",")[0].trim().replace(/\/$/, "");
  const params = {
    mode: "subscription",
    "payment_method_types[0]": "card",
    "success_url": `${origin}/?billing=success`,
    "cancel_url": `${origin}/?billing=cancelled`,
    "client_reference_id": String(user._id),
    "customer_email": user.email,
    "metadata[userId]": String(user._id),
    "subscription_data[metadata][userId]": String(user._id),
  };
  if (process.env.STRIPE_PRICE_ID) {
    params["line_items[0][price]"] = process.env.STRIPE_PRICE_ID;
    params["line_items[0][quantity]"] = "1";
  } else {
    params["line_items[0][price_data][currency]"] = "usd";
    params["line_items[0][price_data][unit_amount]"] = String(PRO_PRICE_USD * 100);
    params["line_items[0][price_data][recurring][interval]"] = "month";
    params["line_items[0][price_data][product_data][name]"] = "Pacely Pro AI";
    params["line_items[0][price_data][product_data][description]"] = "1 month of Pacely AI with higher rate limits (30/min, 300/day)";
    params["line_items[0][quantity]"] = "1";
  }
  const session = await stripePost("/checkout/sessions", params);
  res.json({ url: session.url, sessionId: session.id });
}));

// POST /api/billing/activate-demo — local dev / sandbox Pro activation when Stripe isn't set
router.post("/activate-demo", requireAuth, wrap(async (req, res) => {
  if (!demoBillingAllowed()) {
    return res.status(403).json({ error: "Demo billing is disabled on this server. Use Stripe checkout." });
  }
  const user = await grantProMonth(req.userId);
  if (!user) return res.status(401).json({ error: "Account not found" });
  res.json({
    activated: true,
    sandbox: true,
    ...billingSummary(user),
  });
}));

// POST /api/billing/cancel — cancels auto-renewal (or exits demo Pro immediately if requested)
router.post("/cancel", requireAuth, wrap(async (req, res) => {
  const user = await User.findById(req.userId);
  if (!user) return res.status(401).json({ error: "Account not found" });
  if (user.billingSubscriptionId && stripeConfigured()) {
    await stripePost(`/subscriptions/${encodeURIComponent(user.billingSubscriptionId)}`, {
      cancel_at_period_end: "true",
    });
    user.cancelAtPeriodEnd = true;
  } else {
    user.cancelAtPeriodEnd = true;
    if (req.body && req.body.immediate && demoBillingAllowed()) {
      user.plan = "free";
      user.proExpiresAt = new Date(Date.now() - 1000);
      user.cancelAtPeriodEnd = false;
    }
  }
  await user.save();
  res.json({ cancelled: true, ...billingSummary(user) });
}));

// Stripe webhook handler — exported separately so app.js can mount it with express.raw()
const webhookHandler = wrap(async (req, res) => {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret) return res.status(501).json({ error: "Webhook secret not configured" });
  const sig = req.headers["stripe-signature"];
  if (!verifyStripeSignature(req.body, sig, secret)) {
    return res.status(400).json({ error: "Invalid Stripe signature" });
  }
  let event;
  try {
    event = JSON.parse(Buffer.isBuffer(req.body) ? req.body.toString("utf8") : String(req.body));
  } catch {
    return res.status(400).json({ error: "Invalid webhook JSON" });
  }

  const obj = event?.data?.object || {};
  const userId = obj.client_reference_id || obj.metadata?.userId || obj.subscription_details?.metadata?.userId;

  if (event.type === "checkout.session.completed" && userId && /^[a-f\d]{24}$/i.test(String(userId))) {
    await grantProMonth(userId, { customerId: obj.customer, subscriptionId: obj.subscription });
  } else if (event.type === "invoice.paid" && obj.subscription) {
    const user = await User.findOne({ billingSubscriptionId: obj.subscription });
    if (user && obj.billing_reason !== "subscription_create") {
      await grantProMonth(user._id, { customerId: obj.customer, subscriptionId: obj.subscription });
    }
  } else if (event.type === "customer.subscription.deleted" && obj.id) {
    await User.findOneAndUpdate(
      { billingSubscriptionId: obj.id },
      { plan: "free", proExpiresAt: new Date(Date.now() - 1000), cancelAtPeriodEnd: false }
    );
  }
  res.json({ received: true });
});

module.exports = router;
module.exports.webhookHandler = webhookHandler;
module.exports.grantProMonth = grantProMonth;
