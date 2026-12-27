// Run with: node --test client/test/parseChat.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { classify, parseDate, parseTime, parseDuration, matchSubject, cleanTitle } from "../src/parseChat.mjs";

const NOW = new Date(2026, 11, 18, 10, 0); // Friday 18 Dec 2026, 10:00 local
const subs = [
  { _id: "ds", name: "Data Structures" }, { _id: "os", name: "Operating Systems" }, { _id: "cn", name: "Computer Networks" },
  { _id: "co", name: "Computer Organization" }, { _id: "db", name: "DBMS" },
];
const c = (q, s = subs) => classify(q, s, NOW);

test("study questions are never hijacked by calendar logic (the 'on' / 'add' / 'set' / 'exam' bugs)", () => {
  const qs = [
    "What is a deadlock?", "What is a transaction in DBMS?", "What is recursion?", "What is encapsulation?", "What is TCP congestion control?",
    "What is normalization?", "What is polymorphism?", "What is a planar graph?", "What is one-hot encoding?", "What is convolution?",
    "What are the layers of the OSI model?", "What is a binary tree?", "What is the difference between TCP and UDP?",
    "Addressing modes in computer architecture", "Addition of binary numbers", "Set theory basics", "Set operations: union and intersection",
    "Booking algorithm in hotel systems?", "Bookkeeping with double entry", "Create a linked list in C", "Put simply, what is paging?",
    "Give an example of a deadlock tomorrow", "Explain with an example of paging today", "Examine the role of the scheduler",
    "How to prepare for exam tomorrow?", "What is an exam hall ticket?", "Remind me what a semaphore is", "Schedule of the round robin algorithm",
    "What is the schedule in OS scheduling?", "What is a plan in a compiler optimization?", "Explain the 5 days of ...", "What is the plan nine",
    "Explain what is on the stack", "What is on the heap?", "What is onboarding?", "Define congestion", "What is the time complexity of merge sort?",
    "Explain 3 am problems in networks", "Compare 2 pm and 3 pmo", "explain the may 5 problem", "what is data mining", "explain big data",
    "Describe the 5 marks question pattern", "How many decks of cards in 3 decks problem", "What is Fig. 3 in the paper?", "Solve: 2 hours and 30 minutes in seconds",
  ];
  for (const q of qs) { const r = c(q); assert.equal(r.type, "ask", `"${q}" was routed to ${JSON.stringify(r)}`); }
});

test("calendar lookups", () => {
  for (const q of ["What is on today?", "what's on tomorrow", "What do I have on monday?", "Show my schedule", "my plan for tomorrow", "am I free on 20 december?", "What is the plan for tomorrow?", "do I have anything tomorrow"])
    assert.equal(c(q).type, "schedule", q);
  assert.equal(c("What is on today?").date, "2026-12-18");
  assert.equal(c("what's on 20 december").date, "2026-12-20");
  assert.equal(c("what is on 31 feb").type, "need"); // impossible date -> asks, doesn't silently shift to March
});

test("study plans", () => {
  const p = c("5-day plan for DBMS at 7 pm");
  assert.deepEqual([p.type, p.subject._id, p.days, p.time], ["plan", "db", 5, "19:00"]);
  assert.equal(c("make me a five day plan for operating systems").days, 5);
  assert.equal(c("100 day plan for DBMS").days, 30);
  assert.equal(c("100 day plan for DBMS").capped, 30);
  assert.equal(c("7-day plan for DBMS exam on 25 december").examDate, "2026-12-25");
  assert.equal(c("5-day plan for DBMS exam on 31 feb").type, "need");
  assert.equal(c("5 day plan").type, "need");
  assert.equal(c("5 day plan for DBMS at 25:99").type, "need");
  assert.equal(c("0 day plan for DBMS").type, "need");
});

test("adding events: title, date, time, duration", () => {
  const e = c("Add OS revision tomorrow at 6 pm for 2 hours");
  assert.equal(e.type, "add");
  assert.deepEqual(e.event, { title: "OS revision", subject: "os", date: "2026-12-19", time: "18:00", duration: 120 });
  assert.equal(c("Add Chapter on Paging tomorrow at 6 pm").event.title, "Chapter on Paging");
  assert.equal(c("Add revision for DBMS tomorrow").event.title, "Revision for DBMS");
  assert.equal(c("Remind me to submit assignment on 20 december").event.title, "Submit assignment");
  assert.equal(c("remind me to call mom on 20 december 9:30").event.time, "09:30");
  assert.equal(c("Add DBMS revision for 2 hours 30 minutes tomorrow").event.duration, 150);
  assert.equal(c("Add DBMS revision tomorrow for half an hour").event.duration, 30);
  assert.equal(c("please add DBMS revision tomorrow").event.title, "DBMS revision");
  assert.equal(c("Add DBMS revision").type, "need");            // no day
  assert.equal(c("Add DBMS revision at 25:99 tomorrow").type, "need"); // bad time
  assert.equal(c("Add DBMS revision on 31 feb").type, "need");   // bad date
  assert.equal(c("Add the revision tomorrow").event.title, "Revision");
  assert.equal(c("add tomorrow").event.title, "Study session");
});
test("titles use the subject's own spelling", () => {
  assert.equal(c("add dbms lab on 22 december at 10 am").event.title, "DBMS lab");
  assert.equal(c("add revision for dbmsx tomorrow").event.title, "Revision for dbmsx"); // only whole words are replaced
});
test("relative times: 'in 2 hours' is a start time, not a duration", () => {
  const e = c("remind me to drink water in 2 hours").event;
  assert.deepEqual([e.date, e.time, e.duration], ["2026-12-18", "12:00", 60]);
  const late = classify("remind me to sleep in 3 hours", subs, new Date(2026, 11, 18, 22, 30)).event;
  assert.deepEqual([late.date, late.time], ["2026-12-19", "01:30"]);
});

test("exams", () => {
  assert.deepEqual(c("My Networks exam is on 20 December").event, { title: "Computer Networks exam", subject: "cn", date: "2026-12-20", exam: true, duration: 0 });
  assert.equal(c("My Chemistry exam is on 20 December", []).event.title, "Chemistry exam");
  assert.equal(c("exam on 20 december", []).event.title, "Exam");
  assert.equal(c("Add DBMS exam on 20 december").event.subject, "db");
  assert.equal(c("Add exam").type, "need");
  assert.equal(c("I passed my exam today").type, "ask");
  assert.equal(c("Today the exam covers deadlock").type, "ask");
  assert.equal(c("What is on 2/3 of the syllabus?").type, "ask");
  assert.equal(c("What is on 1/2 of the memory?").type, "ask");
  assert.equal(c("Add OS revision tomorrow in 2 hours").type, "need");
  assert.equal(c("Add OS revision today in 2 hours").event.time, "12:00");
});

test("chat event editing: move/reschedule and delete intents", () => {
  const m = c("move my OS revision to 8 pm");
  assert.equal(m.type, "move");
  assert.equal(m.subject._id, "os");
  assert.equal(m.toTime, "20:00");
  const m2 = c("reschedule DBMS revision to tomorrow");
  assert.equal(m2.type, "move");
  assert.equal(m2.toDate, "2026-12-19");
  const del = c("delete my DBMS session tomorrow");
  assert.equal(del.type, "delete");
  assert.equal(del.subject._id, "db");
  assert.equal(del.date, "2026-12-19");
});

test("greetings", () => { for (const q of ["Hi", "hello!", "thanks", "Thank you."]) assert.equal(c(q).type, "greeting"); assert.equal(c("hi there, what is paging").type, "ask"); });

test("parseDate", () => {
  const d = (s) => parseDate(s, NOW)?.date;
  assert.equal(d("20 december"), "2026-12-20"); assert.equal(d("dec 20"), "2026-12-20"); assert.equal(d("1st jan"), "2027-01-01");
  assert.equal(d("20th of december 2027"), "2027-12-20"); assert.equal(d("2026-12-25"), "2026-12-25"); assert.equal(d("25/12"), "2026-12-25"); assert.equal(d("5/1/27"), "2027-01-05");
  assert.equal(d("today"), "2026-12-18"); assert.equal(d("tomorrow"), "2026-12-19"); assert.equal(d("day after tomorrow"), "2026-12-20"); assert.equal(d("in 3 days"), "2026-12-21");
  assert.equal(d("monday"), "2026-12-21"); assert.equal(d("next friday"), "2026-12-25"); // today is Friday -> next one
  assert.equal(d("18 december"), "2026-12-18"); assert.equal(d("17 december"), "2027-12-17"); // passed -> next year
  assert.equal(d("29 feb"), "2028-02-29"); // leap day finds the next leap year
  assert.deepEqual(parseDate("31 feb", NOW), { error: "That date doesn't exist." });
  assert.deepEqual(parseDate("2026-02-30", NOW), { error: "That date doesn't exist." });
  assert.equal(parseDate("31/13", NOW).error !== undefined, true);
  for (const s of ["5 marks", "3 decks", "march of progress", "no date here", "mondays are boring", "sunlight", "the may problem"]) assert.equal(parseDate(s, NOW), null, s);
});
test("parseTime", () => {
  const T = (s) => parseTime(s)?.time;
  assert.equal(T("6 pm"), "18:00"); assert.equal(T("12 am"), "00:00"); assert.equal(T("12 pm"), "12:00"); assert.equal(T("6:30pm"), "18:30"); assert.equal(T("at 18:30"), "18:30"); assert.equal(T("noon"), "12:00"); assert.equal(T("9 AM"), "09:00");
  assert.ok(parseTime("25:99").error); assert.ok(parseTime("13 pm").error); assert.ok(parseTime("0 am").error); assert.ok(parseTime("6:75 pm").error);
  for (const s of ["7 pmo", "at 5 amazing", "20 december", "version 2.5", "no time"]) assert.equal(parseTime(s), null, s);
});
test("parseDuration", () => {
  const D = parseDuration;
  assert.equal(D("for 2 hours"), 120); assert.equal(D("1.5 hrs"), 90); assert.equal(D("45 min"), 45); assert.equal(D("3 h"), 180); assert.equal(D("2 hours 30 minutes"), 150);
  assert.equal(D("nothing"), 60); assert.equal(D("in 2 hours"), 60); assert.equal(D("1000 hours"), 720); assert.equal(D("1 min"), 5); assert.equal(D("history 5 hist"), 60);
});
test("matchSubject: full name, acronym, distinctive word; never generic words; ambiguity is reported", () => {
  assert.equal(matchSubject("what is data mining", subs).subject, undefined);
  assert.equal(matchSubject("data structures notes", subs).subject._id, "ds");
  assert.equal(matchSubject("computer organization notes", subs).subject._id, "co");
  assert.equal(matchSubject("networks exam", subs).subject._id, "cn");
  assert.equal(matchSubject("os revision", subs).subject._id, "os");
  assert.equal(matchSubject("operating system scheduling", subs).subject._id, "os");
  assert.equal(matchSubject("cn revision", subs).subject._id, "cn");
  assert.equal(matchSubject("dbms", subs).subject._id, "db");
  assert.equal(matchSubject("5-day plan for DBMS", [{ _id: "db2", name: "Database Management Systems" }]).subject._id, "db2");
  assert.equal(matchSubject("computer science", subs).subject, undefined);
  assert.deepEqual(matchSubject("networks", [{ name: "Computer Networks" }, { name: "Wireless Networks" }]).ambiguous.map((s) => s.name), ["Computer Networks", "Wireless Networks"]);
  const info = [{ _id: "x", name: "Information Systems" }];
  assert.equal(matchSubject("what is deadlock", info).subject, undefined); // acronym "is" must not match the word "is"
  assert.deepEqual(matchSubject("anything", []), {}); assert.deepEqual(matchSubject("anything", [{ name: "" }, {}]), {}); assert.deepEqual(matchSubject("anything", undefined), {});
  assert.equal(matchSubject("c++ pointers", [{ _id: "c", name: "C++" }]).subject, undefined); // names that tokenise to 1 letter are never matched
});
test("ambiguous subject asks which one for plans", () => {
  const two = [{ _id: "a", name: "Computer Networks" }, { _id: "b", name: "Wireless Networks" }];
  assert.match(c("5 day plan for networks", two).message, /Computer Networks or Wireless Networks/);
});
test("cleanTitle", () => {
  assert.equal(cleanTitle("Add"), ""); assert.equal(cleanTitle("Add 6 pm tomorrow"), "");
  assert.equal(cleanTitle("Set a reminder to call mom tomorrow"), "Call mom");
});
test("classify never throws on odd input", () => {
  for (const q of ["", "   ", "???", "\n\n", "a".repeat(5000), "add " + "x ".repeat(2000), "😀 add 😀", "<script>alert(1)</script>", null, undefined, 42, "( ) [ ] \\ ^ $ * + ?"])
    assert.doesNotThrow(() => classify(q, subs, NOW), String(q).slice(0, 20));
  assert.doesNotThrow(() => classify("5 day plan for (lab)", [{ _id: "1", name: "(Lab)" }, { _id: "2", name: "C++ [adv]" }], NOW));
});
