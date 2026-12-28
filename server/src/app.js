const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");
const path = require("path");
const fs = require("fs");

const app = express();
app.set("trust proxy", process.env.TRUST_PROXY === "false" ? false : 1);
// Security headers. The CSP also allows Google Identity Services for "Continue with Google".
app.use(helmet({
  crossOriginOpenerPolicy: { policy: "same-origin-allow-popups" },
  contentSecurityPolicy: { directives: {
    defaultSrc: ["'self'"],
    scriptSrc: ["'self'", "https://accounts.google.com/gsi/client"],
    styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com", "https://accounts.google.com/gsi/style"],
    fontSrc: ["'self'", "https://fonts.gstatic.com", "data:"],
    imgSrc: ["'self'", "data:", "https:"],
    workerSrc: ["'self'", "blob:"],
    connectSrc: ["'self'", "https://accounts.google.com/gsi/"],
    frameSrc: ["https://accounts.google.com/gsi/"],
    objectSrc: ["'none'"], baseUri: ["'self'"], frameAncestors: ["'self'"],
  } },
}));
app.use(cors({ origin: (process.env.CLIENT_URL || "http://localhost:5173").split(",") }));

// Stripe webhooks require the raw unparsed JSON body for HMAC signature verification.
const billingRouter = require("./routes/billing");
app.post("/api/billing/webhook", express.raw({ type: "application/json", limit: "1mb" }), billingRouter.webhookHandler);

app.use(express.json({ limit: "1mb" }));

const limiter = (max) => rateLimit({ windowMs: 15 * 60 * 1000, max, standardHeaders: true, legacyHeaders: false });

app.get("/api/health", (req, res) => res.json({ ok: true }));
app.use("/api/auth", limiter(60), require("./routes/auth"));
app.use("/api/billing", limiter(120), billingRouter);
app.use("/api/ai", limiter(180), require("./routes/ai"));
app.use("/api/flashcards", limiter(300), require("./routes/flashcards"));
app.use("/api", limiter(600), require("./routes/data"));

// In production the API also serves the built React app, so the whole product is one deployable unit.
const dist = path.join(__dirname, "..", "..", "client", "dist");
if (fs.existsSync(path.join(dist, "index.html"))) {
  app.use(express.static(dist, { index: false, maxAge: "1h" }));
  app.use((req, res, next) => (req.method === "GET" && !req.path.startsWith("/api") && !path.extname(req.path) ? res.sendFile(path.join(dist, "index.html")) : next()));
}

app.use((req, res) => res.status(404).json({ error: "Not found" }));
app.use((err, req, res, next) => {
  if (err.type === "entity.parse.failed") return res.status(400).json({ error: "Invalid JSON body" });
  if (err.code === 11000) return res.status(409).json({ error: "A record with that value already exists" });
  if (err.name === "ValidationError") return res.status(400).json({ error: err.message });
  if (err.name === "CastError") return res.status(400).json({ error: "Invalid id" });
  if (err.code === "LIMIT_FILE_SIZE") return res.status(413).json({ error: "File is larger than 10 MB" });
  if (err.status) return res.status(err.status).json({ error: err.message });
  console.error(err);
  res.status(500).json({ error: "Something went wrong" });
});

module.exports = app;
