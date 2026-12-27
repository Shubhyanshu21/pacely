// Tiny in-memory sliding-window rate limiter (per user, per process). Protects paid AI calls from runaway loops.
// For several server instances, replace the Map with Redis.
function rateLimit({ windowMs = 60000, max = 20, key = (req) => req.userId || req.ip } = {}) {
  const hits = new Map();
  const sweep = setInterval(() => {
    const now = Date.now();
    for (const [k, arr] of hits) if (!arr.length || now - arr[arr.length - 1] >= windowMs) hits.delete(k);
  }, windowMs);
  if (sweep.unref) sweep.unref();
  const mw = (req, res, next) => {
    const k = String(key(req));
    const now = Date.now();
    const limit = typeof max === "function" ? max(req) : max;
    const arr = (hits.get(k) || []).filter((t) => now - t < windowMs);
    if (arr.length >= limit) {
      res.set("Retry-After", String(Math.max(1, Math.ceil((arr[0] + windowMs - now) / 1000))));
      return res.status(429).json({ error: "You are sending requests too quickly. Please wait a moment and try again.", code: "RATE_LIMIT_EXCEEDED" });
    }
    arr.push(now);
    hits.set(k, arr);
    next();
  };
  mw.reset = () => hits.clear();
  return mw;
}
module.exports = rateLimit;
