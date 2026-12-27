const router = require("express").Router();
const { Flashcard, Subject, Chunk } = require("../models");
const { requireAuth, wrap } = require("../middleware/auth");
const { makeQuestions, addDays, todayStr, isDate } = require("../utils/text");

router.use(requireAuth);

const isId = (v) => typeof v === "string" && /^[a-f\d]{24}$/i.test(v);
const notFound = (res) => res.status(404).json({ error: "Not found" });

async function verifySubject(req, res, id) {
  if (!isId(id)) { res.status(400).json({ error: "Invalid subject" }); return false; }
  if (!(await Subject.exists({ _id: id, user: req.userId }))) { notFound(res); return false; }
  return true;
}

// SM-2 spaced repetition algorithm.
// rating: 0 = Again, 1 = Hard, 2 = Good, 3 = Easy
function sm2Next(card, rating, today) {
  let reps = Number(card.reps) || 0;
  let interval = Number(card.interval) || 0;
  let ease = Number(card.ease) || 2.5;
  const q = rating === 0 ? 1 : rating === 1 ? 3 : rating === 2 ? 4 : 5;

  if (q < 3) {
    reps = 0;
    interval = 1;
  } else {
    if (reps === 0) interval = 1;
    else if (reps === 1) interval = 6;
    else interval = Math.max(1, Math.round(interval * ease));
    if (rating === 1) interval = Math.max(1, Math.round(interval * 0.8));
    if (rating === 3) interval = Math.max(2, Math.round(interval * 1.3));
    reps += 1;
  }
  ease = Math.max(1.3, Number((ease + (0.1 - (5 - q) * (0.08 + (5 - q) * 0.02))).toFixed(2)));
  return { reps, interval, ease, dueDate: addDays(today, interval) };
}

// GET /api/flashcards?subject=&due=1&today=YYYY-MM-DD
router.get("/", wrap(async (req, res) => {
  const q = { user: req.userId };
  if (req.query.subject) {
    if (!isId(req.query.subject)) return res.status(400).json({ error: "Invalid subject" });
    q.subject = req.query.subject;
  }
  const today = isDate(req.query.today) ? req.query.today : todayStr();
  if (req.query.due === "1") q.dueDate = { $lte: today };
  res.json(await Flashcard.find(q).sort("dueDate createdAt"));
}));

// GET /api/flashcards/due?today=YYYY-MM-DD — quick count for Today dashboard
router.get("/due", wrap(async (req, res) => {
  const today = isDate(req.query.today) ? req.query.today : todayStr();
  const [due, total] = await Promise.all([
    Flashcard.countDocuments({ user: req.userId, dueDate: { $lte: today } }),
    Flashcard.countDocuments({ user: req.userId }),
  ]);
  res.json({ due, total, today });
}));

// POST /api/flashcards — create a custom flashcard
router.post("/", wrap(async (req, res) => {
  const body = req.body && typeof req.body === "object" ? req.body : {};
  if (!(await verifySubject(req, res, body.subject))) return;
  const front = typeof body.front === "string" ? body.front.trim().slice(0, 500) : "";
  const back = typeof body.back === "string" ? body.back.trim().slice(0, 1000) : "";
  if (!front || !back) return res.status(400).json({ error: "Enter both front and back text" });
  const topic = (typeof body.topic === "string" ? body.topic.trim().slice(0, 120) : "") || "Notes";
  const dueDate = isDate(body.dueDate) ? body.dueDate : todayStr();
  const card = await Flashcard.create({ user: req.userId, subject: body.subject, topic, front, back, dueDate });
  res.status(201).json(card);
}));

// POST /api/flashcards/generate — auto-build flashcards from uploaded notes for a subject
router.post("/generate", wrap(async (req, res) => {
  const body = req.body && typeof req.body === "object" ? req.body : {};
  if (!(await verifySubject(req, res, body.subject))) return;
  const count = Math.min(15, Math.max(1, Math.round(Number(body.count)) || 6));
  const chunks = await Chunk.find({ user: req.userId, subject: body.subject }).lean();
  const qs = makeQuestions(chunks, count);
  if (!qs.length) return res.status(422).json({ error: "Add more notes for this subject first" });
  const existing = new Set((await Flashcard.find({ user: req.userId, subject: body.subject }).select("front").lean()).map((c) => c.front));
  const today = isDate(body.today) ? body.today : todayStr();
  const toCreate = qs
    .filter((q) => !existing.has(`Complete: ${q.question}`))
    .map((q) => ({
      user: req.userId,
      subject: body.subject,
      topic: q.topic || "Notes",
      front: `Complete: ${q.question}`.slice(0, 500),
      back: `${q.answer}\n\n${q.explanation}`.slice(0, 1000),
      dueDate: today,
    }));
  if (!toCreate.length) return res.json({ created: [], message: "All available cards from these notes are already in your deck." });
  const created = await Flashcard.insertMany(toCreate);
  res.status(201).json({ created });
}));

// POST /api/flashcards/:id/review — apply SM-2 rating (0=Again, 1=Hard, 2=Good, 3=Easy)
router.post("/:id/review", wrap(async (req, res) => {
  const card = await Flashcard.findOne({ _id: req.params.id, user: req.userId });
  if (!card) return notFound(res);
  const rating = Number(req.body?.rating);
  if (![0, 1, 2, 3].includes(rating)) return res.status(400).json({ error: "rating must be 0, 1, 2, or 3" });
  const today = isDate(req.body?.today) ? req.body.today : todayStr();
  const next = sm2Next(card, rating, today);
  Object.assign(card, next);
  await card.save();
  res.json(card);
}));

router.delete("/:id", wrap(async (req, res) => {
  (await Flashcard.findOneAndDelete({ _id: req.params.id, user: req.userId })) ? res.json({ deleted: true }) : notFound(res);
}));

module.exports = router;
module.exports.sm2Next = sm2Next;
