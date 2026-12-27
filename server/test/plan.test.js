const test = require("node:test");
const assert = require("node:assert");
const { weakTopics, buildPlan, labelOf } = require("../src/utils/plan");

const base = { days: 5, start: "2026-12-19", time: "18:00", duration: 90, subjectName: "OS", subject: "s1" };

test("weakTopics: latest quiz wins, repeats count, perfect score clears, unknown topics ignored", () => {
  const topics = ["A", "B", "C"];
  assert.deepStrictEqual(weakTopics([{ weak: ["B"] }, { weak: ["A"] }, { weak: ["A"] }], topics), ["B", "A"]);
  assert.deepStrictEqual(weakTopics([{ weak: [], score: 5, total: 5 }, { weak: ["A"] }, { weak: ["A"] }], topics), []); // graduated
  assert.deepStrictEqual(weakTopics([{ weak: ["Gone", "C"] }], topics), ["C"]);
  assert.deepStrictEqual(weakTopics([], topics), []);
  assert.deepStrictEqual(weakTopics([{}], topics), []);
});
test("buildPlan: weak first, consecutive dates, mock quiz last", () => {
  const ev = buildPlan({ ...base, topics: ["A", "B", "C", "D"], weak: ["C"] });
  assert.strictEqual(ev.length, 5);
  assert.deepStrictEqual(ev.map((e) => e.date), ["2026-12-19", "2026-12-20", "2026-12-21", "2026-12-22", "2026-12-23"]);
  assert.strictEqual(ev[0].title, "Revise C");
  assert.strictEqual(ev[4].title, "Mock quiz: OS");
  assert.ok(ev.every((e) => e.time === "18:00" && e.duration === 90 && e.exam === false));
});
test("buildPlan: every topic is covered when topics outnumber days", () => {
  const topics = Array.from({ length: 12 }, (_, i) => `T${i + 1}`);
  const text = buildPlan({ ...base, topics }).slice(0, 4).map((e) => e.title).join(" | ");
  for (const tp of topics.slice(0, 9)) assert.ok(text.includes(tp) || text.includes("more"), tp); // titles are shortened to 3 names + "+N more"
  const all = buildPlan({ ...base, topics, days: 12 }).map((e) => e.title).join(" ");
  for (const tp of topics) assert.ok(all.includes(tp), `${tp} missing`);
});
test("buildPlan: fewer topics than days repeats them; short plans have no mock", () => {
  const ev = buildPlan({ ...base, topics: ["A", "B"], days: 4 });
  assert.deepStrictEqual(ev.map((e) => e.title), ["Revise A", "Revise B", "Revise A", "Mock quiz: OS"]);
  assert.ok(!buildPlan({ ...base, topics: ["A"], days: 2 }).some((e) => e.title.startsWith("Mock")));
});
test("labelOf merges page topics into ranges and renames Notes", () => {
  assert.strictEqual(labelOf(["Page 7", "Page 8", "Page 9", "Page 12"]), "pages 7\u20139, 12");
  assert.strictEqual(labelOf(["Page 4"]), "page 4");
  assert.strictEqual(labelOf(["Notes"]), "your notes");
  assert.strictEqual(labelOf(["A", "B", "C", "D", "E"]), "A, B, C +2 more");
});
test("labelOf keeps weak topics first even when they are page topics (they must not hide behind '+N more')", () => {
  assert.strictEqual(labelOf(["Page 3", "A", "B", "C", "D"]), "page 3, A, B +2 more");
  assert.strictEqual(labelOf(["A", "Page 9", "Page 8", "B"]), "A, pages 8\u20139, B");
  const ev = buildPlan({ ...base, topics: ["Page 3", "T1", "T2", "T3", "T4", "T5", "T6", "T7", "T8"], weak: ["Page 3"], days: 3 });
  assert.ok(ev[0].title.startsWith("Revise page 3"), ev[0].title);
});
test("weakTopics ignores null/garbage quiz entries instead of crashing", () => {
  assert.deepStrictEqual(weakTopics([null, { weak: ["A"] }], ["A"]), ["A"]);
  assert.deepStrictEqual(weakTopics([null], ["A"]), []);
  assert.deepStrictEqual(weakTopics([5, "x", { weak: "x" }], ["A"]), []);
});
