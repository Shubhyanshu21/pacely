// ---------- shared helpers ----------
const STOP = new Set("the a an of and or to in on is are was what how why does do did with for from that this which can explain tell me about my notes give define when where who".split(" "));
// Words that are long enough to be blanked in a quiz but are useless as an answer.
const GENERIC = new Set("between through called together should because another however whether during before after within without there these those being using about would could their other where while often usually always every following example include includes included known based used uses having become becomes other others whose among across around against toward towards".split(" "));

const lc = (s) => String(s).toLowerCase();
const WORD_RE = /[\p{L}\p{M}\p{N}]+/gu; // Unicode-aware: works for Hindi, Punjabi, accents, etc.
const words = (s) => String(s).match(WORD_RE) || [];
const isAscii = (w) => /^[\x00-\x7f]+$/.test(w);
const cpLen = (w) => Array.from(w).length;
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

// Splits text into sentences. Protects common abbreviations (e.g., i.e., Fig., Dr.) and also splits on the Hindi danda.
const ABBR = /\b(e\.g|i\.e|vs|figs?|eqs?|dr|mr|mrs|ms|prof|approx|cf|al)\./gi;
const sentences = (t) =>
  String(t)
    .replace(ABBR, (m) => m.slice(0, -1) + "\u0001")
    .replace(/\betc\.(?=\s+[a-z])/g, "etc\u0001")
    .split(/(?<=[.!?\u0964])\s+/)
    .map((s) => s.replace(/\u0001/g, ".").trim())
    .filter(Boolean);

const keywords = (q) => words(lc(q)).filter((w) => (isAscii(w) ? w.length > 2 : cpLen(w) >= 2) && !STOP.has(w));

// Very light stemmer so "processes" matches "process" and "scheduling" matches "schedul".
const stem = (w) => (w.length > 4 ? w.replace(/(ing|ed|es|s)$/, "") : w);

// ---------- chunking ----------
const MAX_CHUNK = 900;
const KW_HEADING = /^(chapter|unit|module|lecture|topic)\s+(\d+|[ivxlc]+)\s*[:.\-\u2013\u2014]\s*\S.{0,100}$/i;
const NUM_HEADING = /^\d+(\.\d+)+\s+[A-Z][^.!?]{2,80}$/;

// Returns the heading text if the line is a heading, otherwise null.
function headingOf(l) {
  let m = /^#{1,6}\s+(\S.*)$/.exec(l);
  if (m && m[1].length <= 150) return m[1].trim();
  if (l.length <= 110 && !/[.!?]$/.test(l) && (KW_HEADING.test(l) || NUM_HEADING.test(l))) return l;
  return null;
}

// Breaks one very long line into pieces of at most MAX_CHUNK characters (sentence boundaries first, then words).
function splitLong(line) {
  if (line.length <= MAX_CHUNK) return [line];
  const out = [];
  let cur = "";
  const joinLen = (a, b) => (a ? a.length + 1 : 0) + b.length;
  for (const s of sentences(line)) {
    if (s.length <= MAX_CHUNK) {
      if (cur && joinLen(cur, s) > MAX_CHUNK) { out.push(cur); cur = s; } else cur = cur ? cur + " " + s : s;
      continue;
    }
    for (const word of s.split(/\s+/)) {
      if (word.length > MAX_CHUNK) {
        if (cur) { out.push(cur); cur = ""; }
        for (let i = 0; i < word.length; i += MAX_CHUNK) out.push(word.slice(i, i + MAX_CHUNK));
      } else if (cur && joinLen(cur, word) > MAX_CHUNK) { out.push(cur); cur = word; }
      else cur = cur ? cur + " " + word : word;
    }
  }
  if (cur) out.push(cur);
  return out;
}

// Splits text into passages of at most 900 characters. Markdown "#" lines, "Chapter 3: ..." and "3.2 Title" lines become topics.
// Lines inside ``` code fences are never treated as headings.
function chunkText(raw, { page } = {}) {
  const out = [];
  let topic = null, buf = "", fence = false;
  const flush = () => {
    if (buf.trim()) out.push({ topic: topic || (page ? `Page ${page}` : "Notes"), page, text: buf.trim() });
    buf = "";
  };
  const lines = String(raw || "").split(/\r?\n/).map((line) => line.trim());
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (!l) continue;
    const fm = /^(```|~~~)/.exec(l);
    if (fm) {
      if (fence) { fence = false; continue; }
      const mark = fm[1];
      // Only enter fenced mode if a closing fence appears later, so an unclosed fence doesn't hide headings forever.
      if (lines.slice(i + 1).some((x) => x.startsWith(mark))) { fence = true; continue; }
    }
    const h = fence ? null : headingOf(l);
    if (h) { flush(); topic = h; continue; }
    for (const piece of splitLong(l)) {
      if (buf && buf.length + 1 + piece.length > MAX_CHUNK) flush();
      buf += (buf ? " " : "") + piece;
    }
  }
  flush();
  return out;
}

// ---------- quizzes ----------
const isCandidate = (w) => !/\p{N}/u.test(w) && (isAscii(w) ? w.length >= 6 : cpLen(w) >= 4) && !STOP.has(lc(w)) && !GENERIC.has(lc(w));
const blankRe = (answer) => new RegExp(`(?<![\\p{L}\\p{M}\\p{N}])${escapeRe(answer)}(?![\\p{L}\\p{M}\\p{N}])`, "giu");

// Fill-in-the-blank multiple choice questions built from the student's own notes.
// Every occurrence of the answer is blanked, distractors never appear in the same sentence and prefer the same topic.
function makeQuestions(chunks, count = 5) {
  const pool = [], seen = new Set(), df = new Map(), byTopic = new Map();
  for (const c of chunks) for (const s of sentences(c.text)) {
    if (seen.has(s)) continue;
    const toks = words(s);
    if (toks.length < 8) continue;
    const cand = [...new Set(toks.filter(isCandidate).map(lc))];
    if (!cand.length) continue;
    seen.add(s);
    pool.push({ s, topic: c.topic, cand, tokens: new Set(toks.map(lc)) });
    for (const w of cand) {
      df.set(w, (df.get(w) || 0) + 1);
      if (!byTopic.has(c.topic)) byTopic.set(c.topic, new Set());
      byTopic.get(c.topic).add(w);
    }
  }
  if (pool.length < 2) return [];
  const all = [...df.keys()];
  const out = [];
  for (const p of shuffle(pool)) {
    if (out.length >= count) break;
    // prefer rarer, longer words: they are more likely to be real terms than filler
    const ranked = shuffle([...p.cand]).sort((a, b) => df.get(a) - df.get(b) || cpLen(b) - cpLen(a));
    const answer = ranked[Math.floor(Math.random() * Math.min(3, ranked.length))];
    const len = cpLen(answer), same = byTopic.get(p.topic) || new Set();
    const seenStems = new Set([stem(answer), ...[...p.tokens].map(stem)]);
    const wrong = [];
    for (const o of shuffle(all.filter((x) => x !== answer && !p.tokens.has(x) && !seenStems.has(stem(x))))
      .map((x) => ({ x, score: (same.has(x) ? 0 : 6) + Math.min(10, Math.abs(cpLen(x) - len)) }))
      .sort((a, b) => a.score - a.score)) {
      const st = stem(o.x);
      if (seenStems.has(st)) continue;
      seenStems.add(st);
      wrong.push(o.x);
      if (wrong.length === 3) break;
    }
    if (wrong.length < 2) continue; // not enough distractors for a fair question
    const question = p.s.replace(blankRe(answer), "_____");
    if (question === p.s) continue;
    out.push({ question, options: shuffle([answer, ...wrong]), answer, topic: p.topic, explanation: p.s });
  }
  return out;
}

// ---------- keyword answers (used only when the AI is unavailable) ----------
// Returns up to `max` sentences from `text` that answer `question`, or [] if the passage is not actually relevant.
const stemRe = (k) => new RegExp(`(?<![\\p{L}\\p{M}\\p{N}])${escapeRe(k)}(?:e|s|es|ed|ing|ses)?(?![\\p{L}\\p{M}\\p{N}])`, "u");
function relevantSentences(question, text, max = 2) {
  const kws = [...new Set(keywords(question).map(stem))];
  if (!kws.length) return [];
  const res = kws.map((k) => stemRe(k));
  const need = Math.max(1, Math.ceil(kws.length * 0.6));
  const whole = lc(text);
  if (res.filter((re) => re.test(whole)).length < need) return [];
  return sentences(text)
    .map((s, i) => ({ s, i, n: res.filter((re) => re.test(lc(s))).length }))
    .filter((x) => x.n > 0)
    .sort((a, b) => b.n - a.n || a.i - b.i)
    .slice(0, max)
    .sort((a, b) => a.i - b.i)
    .map((x) => x.s);
}

// ---------- chat history ----------
// The Claude API needs alternating user/assistant turns that start and end with a user turn.
function turns(history, question) {
  const out = [];
  for (const m of [...(Array.isArray(history) ? history : []), { role: "user", text: question }]) {
    const role = m && m.role === "assistant" ? "assistant" : "user";
    const content = String((m && m.text) || "").slice(0, 1500);
    if (!content) continue;
    if (out.length && out[out.length - 1].role === role) out[out.length - 1].content += "\n" + content;
    else out.push({ role, content });
  }
  while (out.length && out[0].role !== "user") out.shift();
  return out;
}

// ---------- dates ----------
const isDate = (s) => {
  const m = typeof s === "string" && /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return false;
  const [y, mo, d] = [+m[1], +m[2], +m[3]];
  const dt = new Date(Date.UTC(y, mo - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d;
};
const isTime = (s) => typeof s === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(s);
const addDays = (s, n) => {
  if (!isDate(s)) throw new RangeError(`Invalid date: ${s}`);
  const [y, m, d] = s.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
};
const daysBetween = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
// tzOffset is the browser's new Date().getTimezoneOffset() (minutes, UTC minus local). Default 0 = UTC.
const todayStr = (tzOffset = 0) => new Date(Date.now() - tzOffset * 60000).toISOString().slice(0, 10);

module.exports = { chunkText, makeQuestions, sentences, keywords, relevantSentences, turns, addDays, todayStr, isDate, isTime, daysBetween, MAX_CHUNK };
