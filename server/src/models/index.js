const { Schema, model } = require("mongoose");
const { isDate, isTime } = require("../utils/text");

const opts = { timestamps: true };
const ref = (name, required = true) => ({ type: Schema.Types.ObjectId, ref: name, required, index: true });
const dateStr = { type: String, required: true, validate: { validator: isDate, message: "Invalid date" }, index: true };

const User = model("User", new Schema({
  name: { type: String, required: true, trim: true, maxlength: 80 },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  password: { type: String, select: false, required: function () { return !this.googleId; } },
  googleId: { type: String, unique: true, sparse: true },
  goalMinutes: { type: Number, default: 120, min: 10, max: 1440 },
  course: { type: String, maxlength: 80 },
  semester: { type: String, maxlength: 20 },
  // Billing & AI usage (15-day free trial -> $4/month Pro AI subscription)
  plan: { type: String, enum: ["trial", "free", "pro"], default: "trial" },
  trialEndsAt: { type: Date, default: () => new Date(Date.now() + 15 * 24 * 60 * 60 * 1000) },
  proExpiresAt: { type: Date },
  cancelAtPeriodEnd: { type: Boolean, default: false },
  billingCustomerId: { type: String },
  billingSubscriptionId: { type: String },
  aiUsage: {
    date: { type: String, default: "" },
    count: { type: Number, default: 0, min: 0 },
  },
}, opts));

const Subject = model("Subject", new Schema({
  user: ref("User"),
  name: { type: String, required: true, trim: true, maxlength: 60 },
  color: { type: String, default: "#0071e3", match: /^#[0-9a-fA-F]{6}$/ },
}, opts));

const Document = model("Document", new Schema({
  user: ref("User"),
  subject: ref("Subject"),
  name: { type: String, required: true, trim: true, maxlength: 120 },
  kind: String,
  size: Number,
  chunkCount: Number,
}, opts));

// Each document is split into small passages so the assistant can search and cite them.
const chunkSchema = new Schema({
  user: ref("User"),
  subject: ref("Subject"),
  document: ref("Document"),
  docName: String,
  topic: String,
  page: Number,
  text: { type: String, required: true },
});
chunkSchema.index({ text: "text", topic: "text" });
const Chunk = model("Chunk", chunkSchema);

const Event = model("Event", new Schema({
  user: ref("User"),
  subject: ref("Subject", false),
  title: { type: String, required: true, trim: true, maxlength: 140 },
  date: dateStr,
  time: { type: String, validate: { validator: (v) => v == null || isTime(v), message: "Invalid time" } },
  duration: { type: Number, default: 60, min: 0, max: 1440 },
  done: { type: Boolean, default: false },
  exam: { type: Boolean, default: false },
}, opts));

const StudySession = model("StudySession", new Schema({
  user: ref("User"),
  subject: ref("Subject", false),
  date: dateStr,
  seconds: { type: Number, required: true, min: 1, max: 86400 },
}, opts));

const Quiz = model("Quiz", new Schema({
  user: ref("User"),
  subject: ref("Subject"),
  score: {
    type: Number,
    required: true,
    min: 0,
    validate: { validator: function (v) { return Number.isFinite(v) && (this.total === undefined || v <= this.total); }, message: "Score cannot exceed total" },
  },
  total: { type: Number, required: true, min: 1 },
  weak: { type: [String], default: [] },
}, opts));

// Spaced repetition flashcards (SM-2 scheduling)
const Flashcard = model("Flashcard", new Schema({
  user: ref("User"),
  subject: ref("Subject"),
  topic: { type: String, trim: true, maxlength: 120, default: "Notes" },
  front: { type: String, required: true, trim: true, maxlength: 500 },
  back: { type: String, required: true, trim: true, maxlength: 1000 },
  reps: { type: Number, default: 0, min: 0 },
  interval: { type: Number, default: 0, min: 0 },
  ease: { type: Number, default: 2.5, min: 1.3 },
  dueDate: dateStr,
}, opts));

module.exports = { User, Subject, Document, Chunk, Event, StudySession, Quiz, Flashcard };
