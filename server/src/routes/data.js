const router = require("express").Router();
const multer = require("multer");
const pdf = require("pdf-parse");
const { Subject, Document, Chunk, Event, StudySession, Quiz, Flashcard, User } = require("../models");
const { requireAuth, wrap } = require("../middleware/auth");
const { chunkText, makeQuestions, sentences, addDays, todayStr, isDate, isTime } = require("../utils/text");
const { weakTopics } = require("../utils/plan");

// Login is required for these resources only, so unknown /api paths still return a plain 404.
router.use(["/subjects", "/documents", "/events", "/sessions", "/stats", "/quizzes"], requireAuth);
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 50 * 1024 * 1024 } });
const notFound = (res) => res.status(404).json({ error: "Not found" });
const pick = (o, keys) => Object.fromEntries(keys.filter((k) => o && k in o).map((k) => [k, o[k]]));
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const isId = (v) => typeof v === "string" && /^[a-f\d]{24}$/i.test(v);
async function verifySubject(req, res, id) {
  if (!isId(id)) { res.status(400).json({ error: "Invalid subject" }); return false; }
  if (!(await Subject.exists({ _id: id, user: req.userId }))) { notFound(res); return false; }
  return true;
}

/* ---------- Subjects ---------- */
router.get("/subjects", wrap(async (req, res) => res.json(await Subject.find({ user: req.userId }).sort("createdAt"))));
router.post("/subjects", wrap(async (req, res) => {
  const name = typeof req.body?.name === "string" ? req.body.name.trim() : "";
  if (!name) return res.status(400).json({ error: "Enter a subject name" });
  if (await Subject.exists({ user: req.userId, name: new RegExp(`^${escapeRe(name)}$`, "i") }))
    return res.status(409).json({ error: "You already have a subject with that name" });
  res.status(201).json(await Subject.create({ ...pick(req.body, ["color"]), name, user: req.userId }));
}));
router.patch("/subjects/:id", wrap(async (req, res) => {
  const body = req.body && typeof req.body === "object" ? req.body : {};
  const update = {};
  if ("name" in body) {
    const name = typeof body.name === "string" ? body.name.trim() : "";
    if (!name) return res.status(400).json({ error: "Enter a subject name" });
    if (await Subject.exists({ _id: { $ne: req.params.id }, user: req.userId, name: new RegExp(`^${escapeRe(name)}$`, "i") }))
      return res.status(409).json({ error: "You already have a subject with that name" });
    update.name = name;
  }
  if ("color" in body) update.color = body.color;
  const s = await Subject.findOneAndUpdate({ _id: req.params.id, user: req.userId }, update, { returnDocument: "after", runValidators: true });
  s ? res.json(s) : notFound(res);
}));
router.delete("/subjects/:id", wrap(async (req, res) => {
  const s = await Subject.findOneAndDelete({ _id: req.params.id, user: req.userId });
  if (!s) return notFound(res);
  await Promise.all([
    ...[Document, Chunk, Quiz, Flashcard].filter(Boolean).map((M) => M.deleteMany({ subject: s._id, user: req.userId })),
    ...[Event, StudySession].map((M) => M.updateMany({ subject: s._id, user: req.userId }, { $unset: { subject: "" } })),
  ]);
  res.json({ deleted: true });
}));

/* ---------- Documents (PDF, TXT, MD) ---------- */
async function saveDocument({ userId, subjectId, name, kind, size, passages }) {
  if (!passages.length) { const e = new Error("No readable text found in this file"); e.status = 422; throw e; }
  const doc = await Document.create({ user: userId, subject: subjectId, name, kind, size, chunkCount: passages.length });
  await Chunk.insertMany(passages.map((p) => ({ ...p, user: userId, subject: subjectId, document: doc._id, docName: name })));
  return doc;
}
async function ownSubject(req, res) {
  const id = req.body?.subject;
  if (!isId(id)) { res.status(400).json({ error: "Invalid subject" }); return null; }
  const s = await Subject.findOne({ _id: id, user: req.userId });
  if (!s) notFound(res);
  return s;
}

router.get("/documents", wrap(async (req, res) => {
  const q = { user: req.userId };
  if (req.query.subject !== undefined && req.query.subject !== "") {
    if (!isId(req.query.subject)) return res.status(400).json({ error: "Invalid subject" });
    q.subject = req.query.subject;
  }
  res.json(await Document.find(q).sort("-createdAt"));
}));

// Rebuild PDF lines from text item Y coordinates so headings (#, Chapter N:, 3.2 Title) survive into chunkText().
function pdfPageText(items) {
  let out = "", lastY = null;
  for (const item of items || []) {
    const str = String(item.str || "");
    if (!str) continue;
    const y = Array.isArray(item.transform) ? item.transform[5] : null;
    if (lastY !== null && y !== null && Math.abs(y - lastY) > 2) out += "\n";
    else if (out && !out.endsWith("\n") && !out.endsWith(" ")) out += " ";
    out += str;
    if (y !== null) lastY = y;
  }
  return out.split("\n").map((l) => l.replace(/[ \t]+/g, " ").trim()).join("\n");
}

router.post("/documents/upload", upload.single("file"), wrap(async (req, res) => {
  if (!req.file) return res.status(400).json({ error: "Attach a file in the 'file' field" });
  const subject = await ownSubject(req, res); if (!subject) return;
  const origName = String(req.file.originalname || "document");
  const ext = (origName.split(".").pop() || "").toLowerCase();
  let passages = [];
  if (ext === "pdf") {
    // Verify PDF magic bytes so renamed non-PDF files are rejected cleanly.
    if (!req.file.buffer || req.file.buffer.subarray(0, 5).toString("ascii") !== "%PDF-") {
      return res.status(415).json({ error: "File does not appear to be a valid PDF" });
    }
    const pages = [];
    try {
      await pdf(req.file.buffer, { pagerender: async (p) => { const c = await p.getTextContent(); const t = pdfPageText(c.items); pages.push(t); return t; } });
    } catch {
      return res.status(422).json({ error: "Could not read this PDF file" });
    }
    pages.forEach((t, i) => passages.push(...chunkText(t, { page: i + 1 })));
  } else if (ext === "txt" || ext === "md") {
    passages = chunkText(req.file.buffer.toString("utf8"));
  } else return res.status(415).json({ error: "Only PDF, TXT and MD files are supported" });
  const doc = await saveDocument({ userId: req.userId, subjectId: subject._id, name: origName.slice(0, 120) || "document", kind: ext, size: req.file.size, passages });
  res.status(201).json(doc);
}));

router.post("/documents/text", wrap(async (req, res) => {
  const subject = await ownSubject(req, res); if (!subject) return;
  const body = req.body && typeof req.body === "object" ? req.body : {};
  const text = typeof body.text === "string" ? body.text : "";
  if (text.length > 500000) return res.status(413).json({ error: "Text is too long" });
  const name = (typeof body.name === "string" ? body.name.trim() : "").slice(0, 120) || "Untitled notes";
  const doc = await saveDocument({ userId: req.userId, subjectId: subject._id, name, kind: "text", size: text.length, passages: chunkText(text) });
  res.status(201).json(doc);
}));

// Accepts pre-extracted PDF/TXT/MD page texts from the browser so files up to 50 MB bypass serverless upload limits.
function parsePageItems(raw) {
  if (!Array.isArray(raw) || !raw.length || raw.length > 2000) return { error: "Provide 1 to 2000 pages" };
  const items = [];
  let totalChars = 0;
  for (let i = 0; i < raw.length; i++) {
    const entry = raw[i];
    if (typeof entry === "string") {
      items.push({ page: null, text: entry });
      totalChars += entry.length;
    } else if (entry && typeof entry === "object" && typeof entry.text === "string") {
      const p = Number.isInteger(entry.page) && entry.page > 0 ? entry.page : null;
      items.push({ page: p, text: entry.text });
      totalChars += entry.text.length;
    } else {
      return { error: "Invalid page entry" };
    }
  }
  if (totalChars > 900000) return { error: "Batch text is too long; split into smaller requests" };
  return { items, totalChars };
}

router.post("/documents/pages", wrap(async (req, res) => {
  const subject = await ownSubject(req, res); if (!subject) return;
  const body = req.body && typeof req.body === "object" ? req.body : {};
  const parsed = parsePageItems(body.pages);
  if (parsed.error) return res.status(400).json({ error: parsed.error });
  const passages = [];
  parsed.items.forEach(({ page, text }, i) => {
    if (text.trim()) passages.push(...chunkText(text, page ? { page } : (typeof body.pages[i] === "string" ? { page: i + 1 } : {})));
  });
  const kind = ["pdf", "txt", "md", "text"].includes(body.kind) ? body.kind : "pdf";
  const name = (typeof body.name === "string" ? body.name.trim() : "").slice(0, 120) || "document.pdf";
  const size = Math.max(parsed.totalChars, Math.min(Number(body.size) || 0, 100 * 1024 * 1024));
  const doc = await saveDocument({ userId: req.userId, subjectId: subject._id, name, kind, size, passages });
  res.status(201).json(doc);
}));

router.post("/documents/:id/pages", wrap(async (req, res) => {
  if (!isId(req.params.id)) return res.status(400).json({ error: "Invalid document" });
  const doc = await Document.findOne({ _id: req.params.id, user: req.userId });
  if (!doc) return notFound(res);
  const body = req.body && typeof req.body === "object" ? req.body : {};
  const parsed = parsePageItems(body.pages);
  if (parsed.error) return res.status(400).json({ error: parsed.error });
  const passages = [];
  parsed.items.forEach(({ page, text }) => {
    if (text.trim()) passages.push(...chunkText(text, page ? { page } : {}));
  });
  if (passages.length) {
    await Chunk.insertMany(passages.map((p) => ({ ...p, user: req.userId, subject: doc.subject, document: doc._id, docName: doc.name })));
    doc.chunkCount = (doc.chunkCount || 0) + passages.length;
    await doc.save();
  }
  res.json(doc);
}));

router.get("/documents/:id", wrap(async (req, res) => {
  const doc = await Document.findOne({ _id: req.params.id, user: req.userId }).lean();
  if (!doc) return notFound(res);
  const chunks = await Chunk.find({ document: doc._id, user: req.userId }).sort("page _id").limit(200).lean();
  res.json({ ...doc, truncated: (doc.chunkCount || 0) > chunks.length, chunks: chunks.map((c) => ({ topic: c.topic, page: c.page, text: c.text })) });
}));

router.get("/documents/:id/summary", wrap(async (req, res) => {
  const doc = await Document.findOne({ _id: req.params.id, user: req.userId });
  if (!doc) return notFound(res);
  const chunks = await Chunk.find({ document: doc._id, user: req.userId }).sort("page _id").lean();
  const by = new Map();
  for (const c of chunks) if (!by.has(c.topic)) by.set(c.topic, sentences(c.text)[0]);
  res.json({ document: doc.name, points: [...by].map(([topic, sentence]) => ({ topic, sentence })) });
}));

router.delete("/documents/:id", wrap(async (req, res) => {
  const d = await Document.findOneAndDelete({ _id: req.params.id, user: req.userId });
  if (!d) return notFound(res);
  await Chunk.deleteMany({ document: d._id, user: req.userId });
  res.json({ deleted: true });
}));

/* ---------- Calendar events ---------- */
const EVENT_FIELDS = ["subject", "title", "date", "time", "duration", "done", "exam"];
function cleanEventBody(raw) {
  const data = pick(raw, EVENT_FIELDS);
  const unset = {};
  if (data.subject === "" || data.subject === null) { delete data.subject; unset.subject = ""; }
  if (data.time === "" || data.time === null) { delete data.time; unset.time = ""; }
  if ("date" in data && !isDate(data.date)) return { error: "Invalid date" };
  if ("time" in data && !isTime(data.time)) return { error: "Invalid time" };
  return { data, unset };
}
// Export all events as a standard iCalendar (.ics) file for Google/Apple Calendar.
function icsEscape(s) {
  return String(s || "").replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
}
router.get("/events/export.ics", wrap(async (req, res) => {
  const events = await Event.find({ user: req.userId }).sort("date time").lean();
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Pacely//Study Calendar//EN",
    "CALSCALE:GREGORIAN",
    "X-WR-CALNAME:Pacely Study Plan",
  ];
  const stamp = new Date().toISOString().replace(/[-:]/g, "").slice(0, 15) + "Z";
  for (const e of events) {
    const d = String(e.date).replace(/-/g, "");
    lines.push("BEGIN:VEVENT");
    lines.push(`UID:${e._id}@pacely.app`);
    lines.push(`DTSTAMP:${stamp}`);
    if (e.exam || !e.time) {
      const next = addDays(e.date, 1).replace(/-/g, "");
      lines.push(`DTSTART;VALUE=DATE:${d}`);
      lines.push(`DTEND;VALUE=DATE:${next}`);
    } else {
      const [hh, mm] = e.time.split(":").map(Number);
      const endMin = hh * 60 + mm + (Number(e.duration) || 60);
      const eh = String(Math.floor(endMin / 60) % 24).padStart(2, "0");
      const em = String(endMin % 60).padStart(2, "0");
      const endDate = endMin >= 1440 ? addDays(e.date, 1).replace(/-/g, "") : d;
      lines.push(`DTSTART:${d}T${String(hh).padStart(2, "0")}${String(mm).padStart(2, "0")}00`);
      lines.push(`DTEND:${endDate}T${eh}${em}00`);
    }
    lines.push(`SUMMARY:${icsEscape(e.title)}`);
    lines.push(`STATUS:${e.done ? "COMPLETED" : "CONFIRMED"}`);
    lines.push("END:VEVENT");
  }
  lines.push("END:VCALENDAR");
  res.setHeader("Content-Type", "text/calendar; charset=utf-8");
  res.setHeader("Content-Disposition", 'attachment; filename="pacely-study-plan.ics"');
  res.send(lines.join("\r\n") + "\r\n");
}));

router.get("/events", wrap(async (req, res) => {
  const q = { user: req.userId };
  const { from, to } = req.query;
  if (from !== undefined && from !== "" && !isDate(from)) return res.status(400).json({ error: "Invalid 'from' date" });
  if (to !== undefined && to !== "" && !isDate(to)) return res.status(400).json({ error: "Invalid 'to' date" });
  if (from || to) q.date = { ...(from && { $gte: from }), ...(to && { $lte: to }) };
  res.json(await Event.find(q).sort("date time"));
}));
router.post("/events", wrap(async (req, res) => {
  const { data, error } = cleanEventBody(req.body && typeof req.body === "object" ? req.body : {});
  if (error) return res.status(400).json({ error });
  if (data.subject && !(await verifySubject(req, res, data.subject))) return;
  res.status(201).json(await Event.create({ ...data, user: req.userId }));
}));
// Used after the student confirms a plan proposed by /api/ai/plan.
router.post("/events/bulk", wrap(async (req, res) => {
  const rawList = req.body && Array.isArray(req.body.events) ? req.body.events.slice(0, 60) : [];
  if (!rawList.length) return res.status(400).json({ error: "Provide at least one event" });
  const cleaned = [];
  for (const item of rawList) {
    if (!item || typeof item !== "object") return res.status(400).json({ error: "Invalid event item" });
    const { data, error } = cleanEventBody(item);
    if (error) return res.status(400).json({ error });
    cleaned.push({ ...data, user: req.userId });
  }
  const ids = [...new Set(cleaned.map((e) => e.subject).filter(Boolean))];
  for (const id of ids) if (!(await verifySubject(req, res, id))) return;
  res.status(201).json(await Event.insertMany(cleaned));
}));
router.patch("/events/:id", wrap(async (req, res) => {
  const { data, unset, error } = cleanEventBody(req.body && typeof req.body === "object" ? req.body : {});
  if (error) return res.status(400).json({ error });
  if (data.subject && !(await verifySubject(req, res, data.subject))) return;
  const update = Object.keys(unset).length ? { $set: data, $unset: unset } : data;
  const e = await Event.findOneAndUpdate({ _id: req.params.id, user: req.userId }, update, { returnDocument: "after", runValidators: true });
  e ? res.json(e) : notFound(res);
}));
router.delete("/events/:id", wrap(async (req, res) => {
  (await Event.findOneAndDelete({ _id: req.params.id, user: req.userId })) ? res.json({ deleted: true }) : notFound(res);
}));

/* ---------- Study sessions and progress ---------- */
router.post("/sessions", wrap(async (req, res) => {
  const body = req.body && typeof req.body === "object" ? req.body : {};
  const subj = body.subject === "" ? undefined : body.subject;
  if (subj && !(await verifySubject(req, res, subj))) return;
  const date = body.date || todayStr();
  if (!isDate(date)) return res.status(400).json({ error: "Invalid date" });
  const seconds = Number(body.seconds);
  if (!Number.isFinite(seconds) || seconds < 1 || seconds > 86400) return res.status(400).json({ error: "seconds must be between 1 and 86400" });
  res.status(201).json(await StudySession.create({ ...(subj && { subject: subj }), seconds: Math.round(seconds), date, user: req.userId }));
}));

router.get("/stats", wrap(async (req, res) => {
  const user = await User.findById(req.userId);
  if (!user) return res.status(401).json({ error: "Account not found" });
  const goal = user.goalMinutes, end = isDate(req.query.today) ? req.query.today : todayStr(), start = addDays(end, -83);
  const [sess, evs] = await Promise.all([
    StudySession.aggregate([{ $match: { user: user._id, date: { $gte: start, $lte: end } } }, { $group: { _id: { d: "$date", s: "$subject" }, sec: { $sum: "$seconds" } } }]),
    Event.find({ user: user._id, date: { $gte: start, $lte: end }, done: true, exam: false }).lean(),
  ]);
  const days = {}, week = {}, weekStart = addDays(end, -6);
  const add = (d, s, min) => { days[d] = (days[d] || 0) + min; if (d >= weekStart) week[s || "other"] = (week[s || "other"] || 0) + min; };
  sess.forEach((x) => add(x._id.d, x._id.s, x.sec / 60));
  evs.forEach((e) => add(e.date, e.subject, e.duration));
  let streak = 0, d = days[end] >= goal ? end : addDays(end, -1);
  while ((days[d] || 0) >= goal) { streak++; d = addDays(d, -1); }
  res.json({ goalMinutes: goal, today: Math.round(days[end] || 0), streak, days, weekBySubject: week });
}));

/* ---------- Quizzes ---------- */
router.post("/quizzes/generate", wrap(async (req, res) => {
  if (!(await verifySubject(req, res, req.body?.subject))) return;
  const chunks = await Chunk.find({ user: req.userId, subject: req.body.subject }).lean();
  const questions = makeQuestions(chunks, Math.min(20, +req.body.count || 5));
  if (!questions.length) return res.status(422).json({ error: "Add more notes for this subject first" });
  res.json({ questions });
}));
router.post("/quizzes", wrap(async (req, res) => {
  const body = req.body && typeof req.body === "object" ? req.body : {};
  if (!(await verifySubject(req, res, body.subject))) return;
  const score = Number(body.score), total = Number(body.total);
  if (!Number.isFinite(total) || total < 1) return res.status(400).json({ error: "total must be at least 1" });
  if (!Number.isFinite(score) || score < 0 || score > total) return res.status(400).json({ error: "score must be between 0 and total" });
  const weak = Array.isArray(body.weak) ? body.weak.filter((w) => typeof w === "string" && w.trim()).slice(0, 50) : [];
  res.status(201).json(await Quiz.create({ subject: body.subject, score, total, weak, user: req.userId }));
}));
router.get("/quizzes/summary", wrap(async (req, res) => {
  const quizzes = await Quiz.find({ user: req.userId }).sort("-createdAt").lean(), out = {};
  for (const q of quizzes) {
    const o = (out[q.subject] ||= { attempts: 0, scoreSum: 0, list: [] });
    if (q.total > 0 && Number.isFinite(q.score / q.total)) { o.attempts++; o.scoreSum += q.score / q.total; }
    o.list.push(q);
  }
  res.json(Object.entries(out).map(([subject, o]) => {
    const allTopics = [...new Set(o.list.flatMap((q) => (Array.isArray(q.weak) ? q.weak : [])))];
    return {
      subject,
      attempts: o.attempts,
      averagePercent: o.attempts ? Math.round((o.scoreSum / o.attempts) * 100) : 0,
      weakTopics: weakTopics(o.list, allTopics),
    };
  }));
}));

module.exports = router;
