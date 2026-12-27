const { JSDOM } = require("jsdom");
const dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "http://localhost/", pretendToBeVisual: true });
global.window = dom.window; global.document = dom.window.document; global.localStorage = dom.window.localStorage;
Object.defineProperty(global, "navigator", { value: dom.window.navigator, configurable: true });
global.IS_REACT_ACT_ENVIRONMENT = true;
global.HTMLElement = dom.window.HTMLElement; global.Node = dom.window.Node; global.Event = dom.window.Event;
const test = require("node:test"); const assert = require("node:assert/strict");
const { render, screen, fireEvent, waitFor, cleanup, act } = require("@testing-library/react");
const { Ask, __calls, __handlers } = require("./.build/bundle.cjs");
const React = require("react");
const h = React.createElement;

const subjects = [{ _id: "os", name: "Operating Systems" }, { _id: "db", name: "DBMS" }];
const reset = () => {
  cleanup(); localStorage.clear(); __calls.length = 0;
  for (const k of Object.keys(__handlers)) delete __handlers[k];
  __handlers.subjects = async () => subjects;
  __handlers.ask = async () => ({ answer: "Plain answer", from: "notes", sources: [{ n: 1, document: "os.pdf", topic: "Deadlock", page: 2 }] });
  __handlers.events = async () => [];
  __handlers.addEvents = async (e) => ({ ok: true });
};
const mount = async () => { const r = render(h(Ask)); await waitFor(() => assert.ok(__calls.some((c) => c.name === "subjects"))); await act(async () => {}); return r; };
const input = () => screen.getByPlaceholderText(/Ask a question/);
const type = (t) => fireEvent.change(input(), { target: { value: t } });
const send = async (t) => { type(t); fireEvent.keyDown(input(), { key: "Enter" }); await act(async () => {}); };
const calls = (n) => __calls.filter((c) => c.name === n);

test("study questions reach the AI, including the ones the old regex hijacked ('on' inside words)", async () => {
  reset(); await mount();
  for (const q of ["What is recursion?", "What is a transaction?", "What is on the heap?", "Addressing modes in CPUs", "Set theory basics"]) {
    __calls.length = 0; await send(q);
    await waitFor(() => assert.equal(calls("ask").length, 1, q));
    assert.equal(calls("events").length, 0, `${q} must not look up the calendar`);
  }
});
test("answer is shown with its source; multiple sources are numbered", async () => {
  reset(); await mount();
  await send("What is a deadlock?");
  await screen.findByText("Plain answer"); assert.ok(screen.getByText("Source: os.pdf › Deadlock, page 2"));
  __handlers.ask = async () => ({ answer: "Two sources [1][2]", from: "notes", sources: [{ n: 1, document: "a.pdf", topic: "T1", page: 1 }, { n: 2, document: "b.pdf", topic: "T2" }] });
  await send("Explain paging"); await screen.findByText(/Two sources/);
  assert.ok(screen.getByText("Source [1]: a.pdf › T1, page 1")); assert.ok(screen.getByText("Source [2]: b.pdf › T2"));
});
test("markdown renders as elements; HTML/script in an answer is shown as text, never executed", async () => {
  reset(); await mount();
  __handlers.ask = async () => ({ answer: "**Bold** and `code`\n- item one\n- item two\n\n1. first\n2. second\n\n```\nlet x = 1;\n```\n<img src=x onerror=\"window.__pwned=1\"><script>window.__pwned=1</script>", from: "general", sources: [] });
  await send("What is a deadlock?"); await screen.findByText("Bold");
  const msgs = document.getElementById("msgs");
  assert.equal(msgs.querySelector("strong").textContent, "Bold"); assert.equal(msgs.querySelectorAll("ul li").length, 2); assert.equal(msgs.querySelectorAll("ol li").length, 2); assert.ok(msgs.querySelector("pre code").textContent.includes("let x = 1;"));
  assert.equal(msgs.querySelector("img"), null); assert.equal(msgs.querySelector("script"), null); assert.equal(window.__pwned, undefined);
  assert.ok(msgs.textContent.includes("<img src=x"), "dangerous markup must be visible as plain text");
  assert.ok(screen.getByText("General knowledge, not from your notes"));
});
test("degraded AI answers show the honest note", async () => {
  reset(); await mount();
  __handlers.ask = async () => ({ answer: "closest passage", from: "notes", sources: [{ n: 1, document: "d", topic: "t" }], degraded: true, note: "The AI helper didn't respond, so this is just the closest passage from your notes." });
  await send("What is a deadlock?"); assert.ok(await screen.findByText(/didn't respond/));
});
test("calendar lookup uses today's date", async () => {
  reset(); await mount(); await send("What is on today?");
  await waitFor(() => assert.equal(calls("events").length, 1)); const d = calls("events")[0].args[0]; assert.match(d, /^\d{4}-\d{2}-\d{2}$/); assert.equal(calls("ask").length, 0);
  await screen.findByText(/Nothing planned/);
});
test("adding an event asks first; a double-click on 'Add to calendar' saves it once", async () => {
  reset(); await mount();
  let release; __handlers.addEvents = (e) => new Promise((r) => { release = () => r({}); });
  await send("Add OS revision tomorrow at 6 pm for 2 hours");
  await screen.findByText(/Add this to your calendar/); assert.equal(calls("addEvents").length, 0, "must not save before confirmation");
  const btn = screen.getByText("Add to calendar");
  fireEvent.click(btn); fireEvent.click(btn); fireEvent.click(btn);
  await act(async () => {}); assert.equal(calls("addEvents").length, 1);
  const ev = calls("addEvents")[0].args[0][0]; assert.equal(ev.title, "OS revision"); assert.equal(ev.subject, "os"); assert.equal(ev.time, "18:00"); assert.equal(ev.duration, 120);
  await act(async () => { release(); }); await screen.findByText(/Done\. 1 item/); assert.equal(screen.queryByText("Add to calendar"), null);
});
test("a failed save shows the error and lets the student retry without duplicates", async () => {
  reset(); await mount(); let n = 0;
  __handlers.addEvents = async () => { if (++n === 1) throw new Error("Server exploded"); return {}; };
  await send("Add OS revision tomorrow at 6 pm");
  fireEvent.click(await screen.findByText("Add to calendar")); await screen.findByText("Server exploded");
  fireEvent.click(screen.getByText("Add to calendar")); await screen.findByText(/Done\. 1 item/); assert.equal(n, 2);
});
test("cancel changes nothing", async () => {
  reset(); await mount(); await send("Add OS revision tomorrow at 6 pm"); fireEvent.click(await screen.findByText("Cancel")); await screen.findByText(/Cancelled/); assert.equal(calls("addEvents").length, 0);
});
test("plan flow: sends subject id, days, time and a start date; shows notes when capped", async () => {
  reset(); await mount();
  __handlers.proposePlan = async () => ({ events: [{ title: "Revise A", date: "2026-12-19", time: "19:00", duration: 90 }, { title: "Mock quiz: DBMS", date: "2026-12-20", time: "19:00", duration: 90 }], trimmedToExam: true });
  await send("100 day plan for DBMS at 7 pm");
  await screen.findByText(/Plans are limited to 30 days/); assert.ok(screen.getByText(/shortened it so it ends before your exam/));
  const a = calls("proposePlan")[0].args; assert.deepEqual([a[0], a[1], a[2]], ["db", 30, "19:00"]); assert.match(a[3], /^\d{4}-\d{2}-\d{2}$/);
  assert.ok(screen.getByText("Add to calendar"));
});
test("impossible dates / times are explained, not silently changed", async () => {
  reset(); await mount(); await send("add revision on 31 feb"); await screen.findByText(/date doesn't exist/);
  await send("add revision tomorrow at 25:99"); await screen.findByText(/time doesn't look right/); assert.equal(calls("addEvents").length, 0);
});
test("the AI only sees real Q&A history, not calendar chatter or errors", async () => {
  reset(); await mount();
  await send("What is a deadlock?"); await screen.findByText("Plain answer");
  await send("What is on today?"); await screen.findByText(/Nothing planned/);
  await send("Add OS revision tomorrow at 6 pm"); await screen.findByText(/Add this to your calendar/);
  await send("and why does it happen?");
  await waitFor(() => assert.equal(calls("ask").length, 2));
  const history = calls("ask")[1].args[3];
  assert.deepEqual(history, [{ role: "user", text: "What is a deadlock?" }, { role: "assistant", text: "Plain answer" }]);
  assert.equal(calls("ask")[1].args[2], "auto");
});
test("subject is matched precisely before searching notes ('data mining' must not pick Data Structures)", async () => {
  reset(); __handlers.subjects = async () => [{ _id: "ds", name: "Data Structures" }, { _id: "os", name: "Operating Systems" }];
  render(h(Ask)); await act(async () => {}); await send("what is data mining");
  await waitFor(() => assert.equal(calls("ask").length, 1)); assert.equal(calls("ask")[0].args[1], undefined);
  await send("os scheduling algorithms"); await waitFor(() => assert.equal(calls("ask").length, 2)); assert.equal(calls("ask")[1].args[1], "os");
});
test("send button and Enter can't double-submit while busy; IME composition Enter doesn't send", async () => {
  reset(); await mount(); let release; __handlers.ask = () => new Promise((r) => { release = () => r({ answer: "late", from: "general", sources: [] }); });
  type("What is paging?"); fireEvent.keyDown(input(), { key: "Enter", isComposing: true }); await act(async () => {}); assert.equal(calls("ask").length, 0, "composition Enter must not send");
  fireEvent.keyDown(input(), { key: "Enter" }); fireEvent.click(screen.getByText("Send")); fireEvent.keyDown(input(), { key: "Enter" }); await act(async () => {});
  assert.equal(calls("ask").length, 1); await act(async () => { release(); }); await screen.findByText("late");
});
test("API errors are shown as messages and the page keeps working", async () => {
  reset(); await mount(); __handlers.ask = async () => { throw new Error("Can't reach the server. Check your connection and try again."); };
  await send("What is paging?"); await screen.findByText(/Can't reach the server/); assert.equal(screen.queryByText("Thinking…"), null);
  __handlers.ask = async () => ({ answer: "back online", from: "general", sources: [] }); await send("What is paging?"); await screen.findByText("back online");
});
test("chat is saved, restored after reload, never restores an unanswerable proposal, and can be cleared", async () => {
  reset(); let r = await mount(); await send("What is a deadlock?"); await screen.findByText("Plain answer");
  await send("Add OS revision tomorrow at 6 pm"); await screen.findByText(/Add this to your calendar/);
  r.unmount(); await mount();
  assert.ok(screen.getByText("Plain answer"), "earlier answer restored"); assert.ok(Array.from(document.querySelectorAll("#msgs .m.u")).some((n) => n.textContent === "What is a deadlock?"), "earlier question restored");
  assert.equal(screen.queryByText(/Add this to your calendar/), null, "stale proposal (no buttons) must not be restored");
  fireEvent.click(screen.getByText("Clear chat")); await act(async () => {});
  assert.equal(screen.queryByText("Plain answer"), null); assert.ok(screen.getByText(/Ask me about your notes/));
});
test("corrupt saved chat doesn't crash the page", async () => {
  reset(); localStorage.setItem("pacely_chat", "{not json"); await mount(); assert.ok(screen.getByText(/Ask me about your notes/));
  cleanup(); localStorage.setItem("pacely_chat", JSON.stringify([{ text: "first" }, null, 5, "str", { text: 42 }, { nope: 1 }, { text: "last" }]));
  try { await mount(); } catch (e) { assert.fail("crashed on malformed saved chat entries: " + e.message); }
  assert.ok(screen.getByText("first")); assert.ok(screen.getByText("last")); // the valid entries survive, the junk is dropped
});
test("example buttons work", async () => {
  reset(); await mount(); fireEvent.click(screen.getByText("What is a deadlock?")); await waitFor(() => assert.equal(calls("ask").length, 1));
});
test("greeting is answered locally", async () => { reset(); await mount(); await send("hi"); await screen.findByText(/Ask me anything/); assert.equal(calls("ask").length, 0); });
