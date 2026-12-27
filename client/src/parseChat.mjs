// Pure, dependency-free parsing of the chat box: decides what the student meant (look up the calendar, make a plan,
// add an event ...) without calling any server. Kept separate from Ask.jsx so it can be unit-tested with `node --test`.

const lc = (s) => String(s).toLowerCase();
const pad = (n) => String(n).padStart(2, "0");
const fmt = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const tok = (s) => lc(s).match(/[\p{L}\p{N}]+/gu) || [];

const MONTH_RE = "(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)";
const MON = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const DAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const NUMWORDS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, fourteen: 14, twenty: 20, thirty: 30 };
const MAX_PLAN_DAYS = 30;

// ---------- dates ----------
// Returns { date: "YYYY-MM-DD" } | { error } | null (no date mentioned).
function make(y, mo, d, explicitYear, now) {
  const valid = (yy) => { const dt = new Date(yy, mo, d); return dt.getFullYear() === yy && dt.getMonth() === mo && dt.getDate() === d ? dt : null; };
  if (explicitYear) { const dt = valid(y); return dt ? { date: fmt(dt) } : { error: "That date doesn't exist." }; }
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  for (let yy = y; yy <= y + 8; yy++) { // loop handles 29 Feb
    const dt = valid(yy);
    if (dt && dt >= todayStart) return { date: fmt(dt) };
  }
  return { error: "That date doesn't exist." };
}
const yr = (s) => (s.length === 2 ? 2000 + +s : +s);

export function parseDate(t, now = new Date()) {
  t = lc(t);
  let m;
  if ((m = t.match(/\b(\d{4})-(\d{2})-(\d{2})\b/))) return make(+m[1], +m[2] - 1, +m[3], true, now);
  if ((m = t.match(new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?${MONTH_RE}\\b(?:,?\\s+(\\d{4})\\b)?`))))
    return make(m[3] ? +m[3] : now.getFullYear(), MON.indexOf(m[2].slice(0, 3)), +m[1], !!m[3], now);
  if ((m = t.match(new RegExp(`\\b${MONTH_RE}\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b(?:,?\\s+(\\d{4})\\b)?`))))
    return make(m[3] ? +m[3] : now.getFullYear(), MON.indexOf(m[1].slice(0, 3)), +m[2], !!m[3], now);
  if ((m = t.match(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b(?!\s+of\b)/))) // day/month[/year], day first; skip fractions like "2/3 of"
    return make(m[3] ? yr(m[3]) : now.getFullYear(), +m[2] - 1, +m[1], !!m[3], now);
  const base = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const plus = (n) => ({ date: fmt(new Date(base.getFullYear(), base.getMonth(), base.getDate() + n)) });
  if (/\bday after tomorrow\b/.test(t)) return plus(2);
  if (/\btomorrow\b/.test(t)) return plus(1);
  if (/\b(today|tonight)\b/.test(t)) return plus(0);
  if ((m = t.match(/\bin\s+(\d{1,3})\s+days?\b/))) return plus(+m[1]);
  if ((m = t.match(new RegExp(`\\b(?:(?:next|this|coming)\\s+)?(${DAYS.join("|")})\\b`)))) {
    const diff = (DAYS.indexOf(m[1]) - base.getDay() + 7) % 7;
    return plus(diff || 7);
  }
  return null;
}

// ---------- times & durations ----------
// Returns { time: "HH:MM" } | { error } | null.
export function parseTime(t) {
  t = lc(t);
  let m;
  if ((m = t.match(/\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/))) {
    const h = +m[1], min = m[2] ? +m[2] : 0;
    if (h < 1 || h > 12 || min > 59) return { error: "That time doesn't look right." };
    return { time: `${pad((h % 12) + (m[3] === "pm" ? 12 : 0))}:${pad(min)}` };
  }
  if (/\bnoon\b/.test(t)) return { time: "12:00" };
  if (/\bmidnight\b/.test(t)) return { time: "00:00" };
  if ((m = t.match(/(?<![\d:])(\d{1,2}):(\d{2})(?![\d:])/))) {
    if (+m[1] > 23 || +m[2] > 59) return { error: "That time doesn't look right." };
    return { time: `${pad(+m[1])}:${pad(+m[2])}` };
  }
  return null;
}

const REL_RE = /\bin\s+(\d+(?:\.\d+)?)\s*(hours?|hrs?|h|minutes?|mins?)\b/;
export function parseDuration(t) {
  t = lc(t).replace(new RegExp(REL_RE, "g"), " "); // "in 2 hours" is a start time, not a duration
  let total = 0, found = false;
  for (const m of t.matchAll(/(?<![\d.])(\d+(?:\.\d+)?)\s*(hours?|hrs?|h|minutes?|mins?)\b/g)) { total += m[2][0] === "h" ? +m[1] * 60 : +m[1]; found = true; }
  if (!found) { if (/\bhalf an hour\b/.test(t)) { total = 30; found = true; } else if (/\ban hour\b/.test(t)) { total = 60; found = true; } }
  return found ? Math.min(720, Math.max(5, Math.round(total))) : 60;
}

// ---------- subjects ----------
const GENERIC_WORDS = new Set("data computer computers systems system introduction intro engineering advanced basic basics theory science sciences management programming applied fundamentals principles analysis design studies technology information language languages lab practical".split(" "));
const FILLER = new Set("of and the to in for a an".split(" "));
const TINY = new Set("is it as at be by do go if in me my no of on or so to up us we am an".split(" "));
const SUB_ABBR = { database: "db", databases: "db" };
const stem2 = (w) => (w.length > 3 ? w.replace(/(ies|es|s)$/, (x) => (x === "ies" ? "y" : "")) : w);

// Finds which subject the text refers to: full name (100), acronym like "os"/"cn"/"dbms" (90), or a distinctive word (70).
// Generic words such as "data" or "computer" never match on their own. Returns { subject } | { ambiguous: [...] } | {}.
export function matchSubject(text, subs) {
  const tt = tok(text), tset = new Set(tt.map(stem2)), joined = ` ${tt.join(" ")} `;
  let best = 0, found = [];
  const anyHit = [];
  for (const s of subs || []) {
    const nt = tok((s && s.name) || "");
    if (!nt.length) continue;
    let score = 0;
    const name = nt.join(" ");
    if (name.length >= 2 && joined.includes(` ${name} `)) score = 100;
    else {
      const noFill = nt.filter((w) => !FILLER.has(w));
      const abbrs = new Set([
        nt.map((w) => w[0]).join(""),
        noFill.map((w) => w[0]).join(""),
        noFill.map((w) => SUB_ABBR[w] || w[0]).join(""),
      ]);
      for (const a of abbrs)
        if (a.length >= 2 && !TINY.has(a) && tt.includes(a)) score = 90;
      if (!score) {
        const sig = nt.filter((w) => w.length > 2 && !GENERIC_WORDS.has(w) && !FILLER.has(w));
        if (sig.length && sig.every((w) => tset.has(stem2(w)))) score = 70;
        else if (sig.some((w) => tset.has(stem2(w)))) anyHit.push(s);
      }
    }
    if (score > best) { best = score; found = [s]; } else if (score && score === best) found.push(s);
  }
  if (best === 70 && anyHit.length) found = [...found, ...anyHit]; // e.g. "networks" fits "Computer Networks" and "Wireless Networks"
  return found.length === 1 ? { subject: found[0] } : found.length > 1 ? { ambiguous: found } : {};
}

// ---------- titles ----------
const ADD_VERB = /^(?:please\s+|pls\s+|kindly\s+)?(?:(?:can|could|would)\s+you\s+)?(?:add|schedule|remind(?:\s+me(?:\s+to)?)?|set(?:\s+up)?|book|create|put)\b/i;
const EVENT_NOUN = /\b(reminders?|sessions?|revision|revise|study|task|event|class|lecture|assignments?|submit|quiz|lab|meeting|deadline|exams?|test|practice|homework|project|presentation|viva|reading)\b/i;
const QUESTION_START = /^(how|what|why|when|where|which|who|whom|whose|is|are|was|were|can|could|should|would|do|does|did|will|explain|tell|define|describe|give|list|compare|solve|derive|prove|write)\b/;
const SCHEDULE_A = /\b(my|today'?s|tomorrow'?s)\s+(plan|schedule|agenda|calendar|timetable)\b/;
const SCHEDULE_B = /\bwhat(?:'?s|\s+is|\s+do\s+i\s+have|\s+have\s+i\s+got)\s+(?:on|planned|scheduled|up)\b/;
const SCHEDULE_B_END = /\b(?:on|planned|scheduled|up)\W*$/; // "what's on?" has no date but is clearly a lookup; "what is on the heap?" is not
const SCHEDULE_C = /\b(?:am\s+i\s+(?:free|busy)|do\s+i\s+have\s+(?:anything|something|any))\b/;
const SCHEDULE_D = /\bwhat(?:'?s|\s+is)\s+(?:the\s+)?(?:plan|schedule|agenda|timetable)\b/;

export function cleanTitle(raw) {
  let s = String(raw).replace(/^(?:please\s+|pls\s+|kindly\s+)?(?:(?:can|could|would)\s+you\s+)?(?:add|schedule|remind\s+me\s+to|remind\s+me|remind|set\s+up|set|book|create|put)(?:\s+|$)(?:a\s+|an\s+|the\s+)?(?:reminder\s+(?:to\s+|for\s+)?)?/i, "").trim();
  const strip = [
    new RegExp(`\\b(?:on\\s+|by\\s+)?(?:the\\s+)?\\d{1,2}(?:st|nd|rd|th)?\\s+(?:of\\s+)?${MONTH_RE}\\b(?:,?\\s+\\d{4})?`, "gi"),
    new RegExp(`\\b(?:on\\s+|by\\s+)?${MONTH_RE}\\s+\\d{1,2}(?:st|nd|rd|th)?\\b(?:,?\\s+\\d{4})?`, "gi"),
    /\b(?:on\s+|by\s+)?\d{4}-\d{2}-\d{2}\b/g,
    /\b(?:on\s+|by\s+)?\d{1,2}\/\d{1,2}(?:\/\d{2,4})?\b/g,
    /\b(?:on\s+|by\s+)?(?:day after tomorrow|tomorrow|today|tonight)\b/gi,
    /\b(?:on\s+)?(?:(?:next|this|coming)\s+)?(?:sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b/gi,
    /\bin\s+\d+\s+days?\b/gi,
    /\bin\s+\d+(?:\.\d+)?\s*(?:hours?|hrs?|h|minutes?|mins?)\b/gi,
    /\b(?:at\s+)?\d{1,2}(?::\d{2})?\s*(?:am|pm)\b/gi,
    /\b(?:at\s+)?(?:[01]?\d|2[0-3]):[0-5]\d\b/g,
    /\b(?:at\s+)?(?:noon|midnight)\b/gi,
    /\bfor\s+(?:\d+(?:\.\d+)?\s*(?:hours?|hrs?|h|minutes?|mins?)\b\s*(?:and\s+)?)+/gi,
    /\bfor\s+(?:half an hour|an hour)\b/gi,
  ];
  for (const re of strip) s = s.replace(re, " ");
  s = s.replace(/\s+/g, " ").trim().replace(/^(?:to|on|at|for|by|about)\s+/i, "").replace(/\s+(?:on|at|for|by|to|in)$/i, "").replace(/[,.;:\-]+$/, "").trim();
  return s ? s[0].toUpperCase() + s.slice(1) : "";
}

const need = (message) => ({ type: "need", message });
const ambiguousMsg = (a) => need(`Which subject: ${a.map((s) => s.name).join(" or ")}? Use its full name.`);

// ---------- main entry ----------
// Returns one of:
//  {type:"greeting"} | {type:"schedule", date} | {type:"plan", subject, days, time, examDate?, capped?}
//  {type:"exam", event} | {type:"add", event} | {type:"need", message} | {type:"ask", subject?}
export function classify(question, subs = [], now = new Date()) {
  const raw = String(question).trim();
  const t = lc(raw);
  const ms = matchSubject(t, subs);
  const sb = ms.subject;
  const d = parseDate(t, now), tm = parseTime(t);
  const rel = t.match(REL_RE);

  if (/^(hi+|hello|hey|thanks|thank you|thx|ok|okay|cool|bye)\b[\s!.?]*$/.test(t)) return { type: "greeting" };

  // 1. calendar lookup: "what is on today", "my schedule", "am I free tomorrow"
  if (SCHEDULE_A.test(t) || (SCHEDULE_B.test(t) && (d || SCHEDULE_B_END.test(t))) || SCHEDULE_C.test(t) || (SCHEDULE_D.test(t) && d)) {
    if (d && d.error) return need(d.error);
    return { type: "schedule", date: d ? d.date : fmt(now) };
  }

  // 2. study plan: "5-day plan for DBMS"
  const pd = t.match(new RegExp(`\\b(\\d+|${Object.keys(NUMWORDS).join("|")})[\\s-]*days?\\b`));
  if (/\bplan\b/.test(t) && pd) {
    if (ms.ambiguous) return ambiguousMsg(ms.ambiguous);
    if (!sb) return need("Which subject should I plan? Mention its name, e.g. “5-day plan for DBMS”.");
    if (tm && tm.error) return need(tm.error);
    const n = NUMWORDS[pd[1]] || +pd[1];
    if (!(n >= 1)) return need("How many days should the plan cover? Try “5-day plan for DBMS”.");
    const out = { type: "plan", subject: sb, days: Math.min(MAX_PLAN_DAYS, n), time: tm ? tm.time : "18:00" };
    if (n > MAX_PLAN_DAYS) out.capped = MAX_PLAN_DAYS;
    if (/\bexams?\b/.test(t) && d) {
      if (d.error) return need(d.error);
      out.examDate = d.date;
    }
    return out;
  }

  const verb = ADD_VERB.test(t);

  // 2b. Move/reschedule or delete an existing calendar event via chat
  const moveVerb = /^(?:please\s+|pls\s+|can you\s+)?(?:move|reschedule|shift|postpone|delay|change)\b/i.test(t);
  const delVerb = /^(?:please\s+|pls\s+|can you\s+)?(?:delete|remove|cancel|drop)\b/i.test(t);
  if (moveVerb && (d || tm) && !QUESTION_START.test(t)) {
    if (d && d.error) return need(d.error);
    if (tm && tm.error) return need(tm.error);
    // Split "... to <new date/time>" when possible to locate the target event by title/subject
    const [left] = raw.split(/\s+to\s+/i);
    const queryText = left.replace(/^(?:please\s+|pls\s+|can you\s+)?(?:move|reschedule|shift|postpone|delay|change)\s+(?:my\s+|the\s+)?/i, "").trim();
    const targetDate = parseDate(left, now);
    const newDate = d && d.date;
    const newTime = tm && tm.time;
    return {
      type: "move",
      subject: sb,
      query: queryText,
      fromDate: targetDate && targetDate.date && targetDate.date !== newDate ? targetDate.date : undefined,
      toDate: newDate,
      toTime: newTime,
    };
  }
  if (delVerb && (d || EVENT_NOUN.test(t) || sb) && !QUESTION_START.test(t)) {
    if (d && d.error) return need(d.error);
    const queryText = raw.replace(/^(?:please\s+|pls\s+|can you\s+)?(?:delete|remove|cancel|drop)\s+(?:my\s+|the\s+)?/i, "").trim();
    return { type: "delete", subject: sb, query: queryText, date: d ? d.date : undefined };
  }

  // 3. exam: "My Networks exam is on 20 December"
  if (/\bexams?\b/.test(t)) {
    const before = t.split(/\bexams?\b/)[0].trim().split(/\s+/).filter(Boolean).length;
    const pastOrNarrative = /\b(passed|failed|finished|completed|done with|after|covers?|covered|was|were|about)\b/.test(t);
    const hasScheduleCue = /\b(is\s+on|on|at|tomorrow|next|coming|scheduled|upcoming|day after)\b/.test(t) || before <= 3;
    const statement = verb || (!QUESTION_START.test(t) && !pastOrNarrative && (/\b(my|our|the)\b/.test(t) && hasScheduleCue || before <= 3));
    if (statement && d) {
      if (d.error) return need(d.error);
      if (ms.ambiguous) return ambiguousMsg(ms.ambiguous);
      const nm = raw.match(/\b(?:my|our|the)\s+(.+?)\s+exams?\b/i);
      const label = sb ? sb.name : nm ? nm[1].replace(/\s+/g, " ").trim() : "";
      return { type: "exam", event: { title: `${label ? label[0].toUpperCase() + label.slice(1) + " " : ""}exam`.replace(/^exam$/, "Exam"), subject: sb && sb._id, date: d.date, exam: true, duration: 0 } };
    }
    if (verb && !d && EVENT_NOUN.test(t)) return need("Which date is the exam? Try “My DBMS exam is on 20 December”.");
  }

  // 4. add an event: needs an add-verb AND a date/time/event word, so "Set theory basics" or "Addressing modes" go to the AI.
  if (verb && (d || tm || rel || EVENT_NOUN.test(t))) {
    if (d && d.error) return need(d.error);
    if (tm && tm.error) return need(tm.error);
    let date = d && d.date, time = tm && tm.time;
    if (rel && !time) { // "in 2 hours"
      const target = new Date(now.getTime() + (rel[2][0] === "h" ? +rel[1] * 60 : +rel[1]) * 60000);
      if (!date) { date = fmt(target); time = `${pad(target.getHours())}:${pad(target.getMinutes())}`; }
      else if (date === fmt(now)) time = `${pad(target.getHours())}:${pad(target.getMinutes())}`;
      else return need("Did you mean that date, or relative to now (e.g. “in 2 hours”)? Please give a clock time like 6 pm.");
    }
    if (!date) return need("Which day? Try “add DBMS revision tomorrow at 6 pm for 2 hours”.");
    let title = cleanTitle(raw) || (sb ? `Study ${sb.name}` : "Study session");
    if (sb && sb.name && !/\s/.test(sb.name.trim())) // use the subject's own spelling: "dbms lab" -> "DBMS lab"
      title = title.replace(new RegExp(`(?<![\\p{L}\\p{N}])${sb.name.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}\\p{N}])`, "iu"), sb.name.trim());
    return { type: "add", event: { title, subject: sb && sb._id, date, time: time || "18:00", duration: parseDuration(t) } };
  }

  return { type: "ask", subject: sb };
}
