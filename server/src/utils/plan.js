const { addDays } = require("./text");

const PAGE = /^Page (\d+)$/;
const pageNo = (t) => { const m = PAGE.exec(t); return m ? +m[1] : null; };

// A topic is "weak" if it was weak in the most recent quiz, or weak in at least two of the last three
// quizzes (unless the latest quiz was perfect). Topics that stop appearing therefore "graduate" automatically.
// `quizzes` must be newest first.
function weakTopics(quizzes, topics) {
  const recent = (quizzes || []).filter((q) => q && typeof q === "object").slice(0, 3);
  if (!recent.length) return [];
  const list = (q) => [...new Set(Array.isArray(q && q.weak) ? q.weak : [])];
  const latest = list(recent[0]);
  const perfect = recent[0].total > 0 && recent[0].score === recent[0].total;
  const counts = new Map();
  for (const q of recent) for (const t of list(q)) counts.set(t, (counts.get(t) || 0) + 1);
  const repeat = perfect ? [] : [...counts].filter(([t, n]) => n >= 2 && !latest.includes(t)).map(([t]) => t);
  return [...latest, ...repeat].filter((t) => topics.includes(t));
}

// "Page 7", "Page 8", "Page 9" -> "pages 7–9"; generic "Notes" -> "your notes"; long lists are shortened.
// The label keeps the order of `group` (weak topics come first), and all page topics are merged where the first one appears.
function labelOf(group) {
  const pages = group.map(pageNo).filter((n) => n !== null).sort((a, b) => a - b);
  const parts = [];
  let pagesAt = -1;
  for (const t of group) {
    if (pageNo(t) === null) parts.push(t === "Notes" ? "your notes" : t);
    else if (pagesAt < 0) { pagesAt = parts.length; parts.push(null); }
  }
  if (pagesAt >= 0) {
    const ranges = [];
    let s = pages[0], p = s;
    for (const n of [...pages.slice(1), Infinity]) {
      if (n === p + 1) { p = n; continue; }
      ranges.push(s === p ? `${s}` : `${s}\u2013${p}`);
      s = p = n;
    }
    parts[pagesAt] = `${pages.length > 1 ? "pages" : "page"} ${ranges.join(", ")}`;
  }
  return parts.length > 3 ? `${parts.slice(0, 3).join(", ")} +${parts.length - 3} more` : parts.join(", ");
}

// Pure planner: every topic is covered at least once when there are enough days; weak topics come first.
// If there are fewer topics than study days, topics repeat (weak ones first). The last day is a mock quiz when days > 2.
function buildPlan({ topics, weak = [], days, start, time, duration, subjectName, subject }) {
  const rest = topics.filter((t) => !weak.includes(t));
  const named = rest.filter((t) => pageNo(t) === null);
  const paged = rest.filter((t) => pageNo(t) !== null).sort((a, b) => pageNo(a) - pageNo(b));
  const ordered = [...weak.filter((t) => topics.includes(t)), ...named, ...paged];
  const mock = days > 2;
  const slots = mock ? days - 1 : days;
  const groups = Array.from({ length: slots }, (_, i) =>
    ordered.length >= slots
      ? ordered.slice(Math.floor((i * ordered.length) / slots), Math.floor(((i + 1) * ordered.length) / slots))
      : [ordered[i % ordered.length]]
  );
  return Array.from({ length: days }, (_, i) => ({
    subject,
    title: mock && i === days - 1 ? `Mock quiz: ${subjectName}` : `Revise ${labelOf(groups[i])}`,
    date: addDays(start, i), time, duration, exam: false, done: false,
  }));
}

module.exports = { weakTopics, buildPlan, labelOf };
