const router = require("express").Router();
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const { OAuth2Client } = require("google-auth-library");
const models = require("../models");
const { User } = models;
const { requireAuth, wrap } = require("../middleware/auth");
const { DAY_MS, TRIAL_DAYS, billingSummary } = require("../utils/billing");

const sign = (u) => jwt.sign({ sub: u.id }, process.env.JWT_SECRET, { expiresIn: "7d" });
const pub = (u) => ({
  id: u.id,
  name: u.name,
  email: u.email,
  goalMinutes: u.goalMinutes,
  course: u.course,
  semester: u.semester,
  hasPassword: Boolean(u.password || u._hasPassword),
  billing: billingSummary(u),
});
const bad = (res, msg) => res.status(400).json({ error: msg });

router.post("/register", wrap(async (req, res) => {
  const { name, email, password } = req.body || {};
  if (typeof name !== "string" || !name.trim()) return bad(res, "Enter your name");
  if (typeof email !== "string" || !/^\S+@\S+\.\S+$/.test(email)) return bad(res, "Enter a valid email address");
  if (typeof password !== "string" || password.length < 8) return bad(res, "Use at least 8 characters for the password");
  if (await User.exists({ email: email.toLowerCase() })) return res.status(409).json({ error: "An account with this email already exists" });
  const trialEndsAt = new Date(Date.now() + TRIAL_DAYS * DAY_MS);
  const user = await User.create({ name: name.trim(), email, password: await bcrypt.hash(password, 12), plan: "trial", trialEndsAt });
  res.status(201).json({ token: sign(user), user: pub(user) });
}));

router.post("/login", wrap(async (req, res) => {
  const { email, password } = req.body || {};
  if (typeof email !== "string" || typeof password !== "string") return bad(res, "Enter your email and password");
  const user = await User.findOne({ email: email.toLowerCase() }).select("+password");
  // Same message for unknown email and wrong password so accounts cannot be probed.
  if (!user || !user.password || !(await bcrypt.compare(password, user.password))) return res.status(401).json({ error: "Email or password is incorrect" });
  res.json({ token: sign(user), user: pub(user) });
}));


// Public client configuration (runtime env so Docker/Render don't need a rebuild when adding Google Sign-In).
router.get("/config", (req, res) => {
  res.json({ googleClientId: process.env.GOOGLE_CLIENT_ID || "" });
});

// Google sign-in: the front end sends the ID token (credential) from Google Identity Services.
// The server verifies it with Google, so a client can never claim to be someone else.
let gclient = null;
router.post("/google", wrap(async (req, res) => {
  if (!process.env.GOOGLE_CLIENT_ID) return res.status(501).json({ error: "Google sign-in is not configured on this server" });
  const { credential } = req.body || {};
  if (typeof credential !== "string") return bad(res, "Missing Google credential");
  gclient ||= new OAuth2Client(process.env.GOOGLE_CLIENT_ID);
  let p;
  try {
    p = (await gclient.verifyIdToken({ idToken: credential, audience: process.env.GOOGLE_CLIENT_ID })).getPayload();
  } catch {
    return res.status(401).json({ error: "Google sign-in failed. Please try again." });
  }
  if (!p.email || !p.email_verified) return res.status(401).json({ error: "Your Google email is not verified" });
  const email = p.email.trim().toLowerCase();
  let user = await User.findOne({ $or: [{ googleId: p.sub }, { email }] });
  try {
    if (!user) {
      user = await User.create({
        name: (p.name || email.split("@")[0]).trim().slice(0, 80),
        email,
        googleId: p.sub,
        plan: "trial",
        trialEndsAt: new Date(Date.now() + TRIAL_DAYS * DAY_MS),
      });
    } else if (!user.googleId) {
      user.googleId = p.sub;
      await user.save(); // links an existing email account
    }
  } catch (err) {
    // Handle concurrent double-callback / duplicate-key race cleanly by re-fetching the existing user.
    if (err && err.code === 11000) {
      user = await User.findOne({ $or: [{ googleId: p.sub }, { email }] });
      if (!user) return res.status(409).json({ error: "An account conflict occurred. Please sign in with email or try again." });
    } else {
      throw err;
    }
  }
  res.json({ token: sign(user), user: pub(user) });
}));

router.get("/me", requireAuth, wrap(async (req, res) => {
  const user = await User.findById(req.userId).select("+password");
  if (!user) return res.status(401).json({ error: "Account not found" });
  user._hasPassword = Boolean(user.password);
  user.password = undefined;
  res.json({ user: pub(user) });
}));

router.post("/password", requireAuth, wrap(async (req, res) => {
  const { currentPassword, newPassword } = req.body || {};
  if (typeof newPassword !== "string" || newPassword.length < 8) return bad(res, "Use at least 8 characters for the new password");
  const user = await User.findById(req.userId).select("+password");
  if (!user) return res.status(401).json({ error: "Account not found" });
  if (user.password) {
    if (typeof currentPassword !== "string" || !(await bcrypt.compare(currentPassword, user.password)))
      return res.status(401).json({ error: "Current password is incorrect" });
  }
  user.password = await bcrypt.hash(newPassword, 12);
  await user.save();
  res.json({ updated: true });
}));

router.patch("/me", requireAuth, wrap(async (req, res) => {
  const body = req.body && typeof req.body === "object" ? req.body : {};
  const allowed = {};
  for (const k of ["name", "goalMinutes", "course", "semester"]) if (k in body) allowed[k] = body[k];
  const user = await User.findByIdAndUpdate(req.userId, allowed, { returnDocument: "after", runValidators: true });
  if (!user) return res.status(401).json({ error: "Account not found" });
  res.json({ user: pub(user) });
}));

// Deletes the account and everything that belongs to it.
router.delete("/me", requireAuth, wrap(async (req, res) => {
  await Promise.all(["Subject", "Document", "Chunk", "Event", "StudySession", "Quiz", "Flashcard"].filter((n) => models[n]).map((n) => models[n].deleteMany({ user: req.userId })));
  await User.findByIdAndDelete(req.userId);
  res.json({ deleted: true });
}));

module.exports = router;
