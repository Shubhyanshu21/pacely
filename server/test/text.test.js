const test = require("node:test");
const assert = require("node:assert");
const t = require("../src/utils/text");

// ---- original tests (unchanged) ----
test("chunkText uses \\# lines as topics", () => {
  const c = t.chunkText("# Deadlock\nA deadlock is bad.\n# Paging\nPaging maps pages.");
  assert.deepStrictEqual(c.map((x) => x.topic), ["Deadlock", "Paging"]);
});
test("chunkText labels pages when there are no headings", () => {
  assert.strictEqual(t.chunkText("Plain text without headings.", { page: 3 })[0].topic, "Page 3");
});
test("makeQuestions blanks a keyword and includes the answer as an option", () => {
  const notes = "A deadlock occurs when a set of processes wait forever for resources held by each other.\nPaging divides physical memory into fixed size frames and logical memory into pages of equal size.";
  const qs = t.makeQuestions(t.chunkText(notes), 2);
  assert.ok(qs.length >= 1);
  for (const q of qs) { assert.ok(q.question.includes("_____")); assert.ok(q.options.includes(q.answer)); }
});
test("addDays handles month boundaries", () => {
  assert.strictEqual(t.addDays("2026-12-30", 3), "2027-01-02");
  assert.strictEqual(t.addDays("2028-02-28", 1), "2028-02-29");
});
test("turns builds alternating user/assistant messages ending with the question", () => {
  const m = t.turns([{ role: "user", text: "a" }, { role: "assistant", text: "b" }], "c");
  assert.deepStrictEqual(m.map((x) => x.role), ["user", "assistant", "user"]);
  assert.strictEqual(m[2].content, "c");
});

// ---- regression tests for the bugs found in review ----
test("chunkText never makes a chunk longer than 900 chars (one huge line, huge word, many sentences)", () => {
  for (const text of ["Paging divides memory into frames. ".repeat(300), "x".repeat(5000), ("word ".repeat(400)).trim(), ("A".repeat(50) + ". ").repeat(100)]) {
    const cs = t.chunkText(text, { page: 1 });
    assert.ok(cs.length > 1);
    for (const c of cs) assert.ok(c.text.length <= t.MAX_CHUNK, `chunk of ${c.text.length}`);
  }
});
test("chunkText keeps all words (nothing lost when splitting)", () => {
  const text = "Alpha beta gamma. ".repeat(200);
  const joined = t.chunkText(text).map((c) => c.text).join(" ");
  assert.strictEqual(joined.split(/\s+/).length, text.trim().split(/\s+/).length);
});
test("chunkText ignores # comments inside code fences", () => {
  const cs = t.chunkText("# Loops\nUse loops.\n```python\n# this is a comment\nx = 1\n```\nMore text.");
  assert.deepStrictEqual([...new Set(cs.map((c) => c.topic))], ["Loops"]);
});
test("chunkText recognises 'Chapter 3: ...' and '3.2 Title' headings, not numbered body lines", () => {
  const cs = t.chunkText("Chapter 3: Memory Management\nIntro text.\n3.2 Paging Basics\nPaging text.\n1. Mutual exclusion\nSecond text.");
  assert.deepStrictEqual(cs.map((c) => c.topic), ["Chapter 3: Memory Management", "3.2 Paging Basics"]);
  assert.ok(cs[1].text.includes("1. Mutual exclusion"));
});
test("sentences does not split on abbreviations and splits on the Hindi danda", () => {
  assert.strictEqual(t.sentences("Dr. Smith proposed it, e.g. in Fig. 3 of the paper. It worked.").length, 2);
  assert.strictEqual(t.sentences("यह पहला वाक्य है। यह दूसरा वाक्य है।").length, 2);
  assert.strictEqual(t.sentences("It has files, etc. and more. Next one.").length, 2);
});

const NOTES = `# Deadlock
A deadlock occurs when a set of processes wait forever for resources held by each other.
Four conditions must hold together: mutual exclusion, hold and wait, no preemption, and circular wait.
# Paging
Paging divides physical memory into fixed-size frames and logical memory into pages of the same size.
The page table stores the mapping between logical pages and physical frames for every process.
# Semaphores
A semaphore is an integer variable that is accessed only through two atomic operations called wait and signal.`;

test("makeQuestions: answer is never visible in the question, options unique, 3+ options, distractors not from same sentence", () => {
  const chunks = t.chunkText(NOTES + "\nRecursion is when a function calls itself, and recursion needs a base case to stop.");
  for (let i = 0; i < 300; i++) for (const q of t.makeQuestions(chunks, 5)) {
    assert.ok(!new RegExp(`\\b${q.answer}\\b`, "i").test(q.question), `leak: ${q.question}`);
    assert.ok(q.options.includes(q.answer));
    assert.strictEqual(new Set(q.options).size, q.options.length);
    assert.ok(q.options.length >= 3);
    for (const o of q.options.filter((o) => o !== q.answer)) {
      assert.ok(!new RegExp(`\\b${o}\\b`, "i").test(q.explanation), `distractor "${o}" is in its own sentence`);
      assert.notStrictEqual(o.replace(/s$/, ""), q.answer.replace(/s$/, ""), `plural/singular duplicate "${o}" vs "${q.answer}"`);
    }
  }
});
test("makeQuestions never blanks filler words", () => {
  const filler = new Set(["between", "through", "called", "together", "because", "another", "should"]);
  const chunks = t.chunkText(NOTES);
  for (let i = 0; i < 300; i++) for (const q of t.makeQuestions(chunks, 5)) assert.ok(!filler.has(q.answer), q.answer);
});
test("makeQuestions returns [] when it cannot build fair questions", () => {
  assert.deepStrictEqual(t.makeQuestions([]), []);
  assert.deepStrictEqual(t.makeQuestions(t.chunkText("Too short.")), []);
});
test("makeQuestions works for non-English (Hindi) notes", () => {
  const hi = "# प्रक्रिया\nप्रक्रिया एक चल रहे प्रोग्राम का उदाहरण है जो मेमोरी में रहता है और प्रोसेसर द्वारा चलाया जाता है।\nथ्रेड प्रक्रिया के भीतर निष्पादन की सबसे छोटी इकाई है जो संसाधन साझा करती है और तेज चलती है।\nसेमाफोर एक पूर्णांक चर है जिसे केवल दो परमाणु संक्रियाओं द्वारा नियंत्रित किया जाता है जैसे प्रतीक्षा।";
  const qs = t.makeQuestions(t.chunkText(hi), 3);
  assert.ok(qs.length >= 1, "no questions generated");
  for (const q of qs) { assert.ok(q.question.includes("_____")); assert.ok(q.options.includes(q.answer)); }
});

test("relevantSentences only answers when the passage really matches", () => {
  const passage = "A deadlock occurs when processes wait forever. The capital of this idea is circular wait.";
  assert.deepStrictEqual(t.relevantSentences("What is the capital of France?", passage), []);
  assert.ok(t.relevantSentences("What is a deadlock?", passage)[0].startsWith("A deadlock occurs"));
  assert.ok(t.relevantSentences("how do processes wait", passage).length > 0); // stemming: processes/process
  assert.deepStrictEqual(t.relevantSentences("???", passage), []);
});
test("keywords handles non-English", () => { assert.ok(t.keywords("प्रक्रिया क्या है").includes("प्रक्रिया")); });

test("isDate / isTime / addDays validate input", () => {
  assert.ok(t.isDate("2028-02-29")); assert.ok(!t.isDate("2026-02-31")); assert.ok(!t.isDate("tomorrow")); assert.ok(!t.isDate(20261220)); assert.ok(!t.isDate("2026-2-3"));
  assert.ok(t.isTime("00:00")); assert.ok(t.isTime("23:59")); assert.ok(!t.isTime("24:00")); assert.ok(!t.isTime("banana")); assert.ok(!t.isTime("6:30"));
  assert.throws(() => t.addDays("tomorrow", 1), RangeError);
  assert.throws(() => t.addDays("", 1), RangeError);
  assert.strictEqual(t.daysBetween("2026-12-18", "2026-12-20"), 2);
});
test("todayStr respects the browser's timezone offset (IST is -330)", () => {
  const real = Date.now; Date.now = () => Date.parse("2026-12-18T20:00:00Z"); // 01:30 on the 19th in India
  try { assert.strictEqual(t.todayStr(), "2026-12-18"); assert.strictEqual(t.todayStr(-330), "2026-12-19"); } finally { Date.now = real; }
});
test("turns copes with junk input", () => {
  assert.deepStrictEqual(t.turns("notanarray", "hello"), [{ role: "user", content: "hello" }]);
  assert.deepStrictEqual(t.turns([null, { role: "user" }, { role: "assistant", text: "ok" }], "q").map((x) => x.role), ["user"]);
  assert.deepStrictEqual(t.turns([{ role: "user", text: "prev" }], "now"), [{ role: "user", content: "prev\nnow" }]);
});
test("relevantSentences uses word-start boundaries (no 'cat'->'education' false positives)", () => {
  assert.deepStrictEqual(t.relevantSentences("cat", "Education is very important for students."), []);
  assert.deepStrictEqual(t.relevantSentences("art", "Start the process immediately."), []);
  assert.deepStrictEqual(t.relevantSentences("log", "Boolean logic evaluates true or false."), []);
  assert.ok(t.relevantSentences("making", "This makes the algorithm faster.").length === 1);
});
test("chunkText does not hide headings after an unclosed code fence", () => {
  const cs = t.chunkText("# Intro\nHello\n```\ncode\n# Real Heading\nImportant content");
  assert.deepStrictEqual(cs.map((c) => c.topic), ["Intro", "Real Heading"]);
});
