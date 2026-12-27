import { useEffect, useRef, useState } from "react";
import { api } from "../api";
import { today, addDays, fd } from "../util";
import { classify } from "../parseChat.mjs";
import Md from "../Md";

const list = (evs) => evs.map((e) => `• ${e.title} — ${fd(e.date)}${e.time ? ", " + e.time : ""}${e.exam ? "" : ` (${e.duration} min)`}`).join("\n");
const EXAMPLES = ["What is a deadlock?", "5-day plan for DBMS", "Add OS revision tomorrow at 6 pm for 2 hours", "My Networks exam is on 20 December", "What is on today?"];
const WELCOME = { text: "Hi! Ask me about your notes, plan your week, or say “move my OS revision to 8 pm”. I will always ask before changing your calendar." };
const KEY = "pacely_chat"; // cleared on logout by api.js

function loadChat() {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || "null");
    const a = Array.isArray(raw) ? raw.filter((m) => m && typeof m === "object" && typeof m.text === "string") : [];
    if (a.length) {
      while (a.length > 1 && a[a.length - 1].prop) a.pop();
      return a.slice(-60);
    }
  } catch { /* ignore corrupt or unavailable storage */ }
  return [WELCOME];
}
const srcLine = (s) => `${s.document} › ${s.topic}${s.page ? `, page ${s.page}` : ""}`;

function findMatchingEvent(events, intent) {
  const q = String(intent.query || "").toLowerCase();
  const qTokens = q.match(/[\p{L}\p{N}]+/gu)?.filter((w) => w.length > 2 && !["the", "for", "and", "session", "event", "task", "class", "plan"].includes(w)) || [];
  let pool = events;
  if (intent.subject?._id) pool = pool.filter((e) => e.subject === intent.subject._id);
  if (!pool.length) pool = events;
  const scored = pool.map((e) => {
    const tl = String(e.title || "").toLowerCase();
    let score = 0;
    if (intent.subject?._id && e.subject === intent.subject._id) score += 5;
    for (const w of qTokens) if (tl.includes(w)) score += 3;
    return { e, score };
  }).filter((x) => x.score > 0 || pool.length === 1).sort((a, b) => b.score - a.score);
  return scored[0]?.e || null;
}

export default function Ask({ billing, onBillingChange, go }) {
  const [subs, setSubs] = useState([]);
  const [msgs, setMsgs] = useState(loadChat);
  const [pend, setPend] = useState(null); // { kind: "add" | "move" | "delete", items, patch? }
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [mode, setMode] = useState("auto");
  const [paywall, setPaywall] = useState(false);
  const box = useRef(null);
  const msgsRef = useRef(msgs);
  const lock = useRef(false);
  msgsRef.current = msgs;

  useEffect(() => {
    const load = () => api.subjects().then(setSubs).catch(() => {});
    load();
    window.addEventListener("focus", load);
    return () => window.removeEventListener("focus", load);
  }, []);
  useEffect(() => { box.current && (box.current.scrollTop = box.current.scrollHeight); }, [msgs]);
  useEffect(() => {
    try { localStorage.setItem(KEY, JSON.stringify(msgs.slice(-60).map((m) => ({ ...m, text: String(m.text).slice(0, 4000) })))); } catch { /* ignore */ }
  }, [msgs]);
  const say = (m) => setMsgs((x) => [...x, m]);

  async function send(text) {
    const question = (text ?? q).trim();
    if (!question || busy || lock.current) return;
    lock.current = true;
    const intent = classify(question, subs);
    const history = msgsRef.current.filter((m) => m.ai).slice(-8).map((m) => ({ role: m.u ? "user" : "assistant", text: m.text }));
    setQ(""); setPend(null); setPaywall(false); say({ u: true, text: question, ai: intent.type === "ask" }); setBusy(true);
    try {
      switch (intent.type) {
        case "greeting":
          say({ text: "Hi! Ask me anything, try “5-day plan for DBMS”, or say “move my OS revision to 8 pm”." });
          break;
        case "need":
          say({ text: intent.message });
          break;
        case "schedule": {
          const d = intent.date, ev = await api.events(d, d);
          say({ text: ev.length ? `Plan for ${fd(d)}:\n${list(ev)}` : `Nothing planned for ${fd(d)}. Ask me to add something.` });
          break;
        }
        case "plan": {
          const tomorrow = addDays(today(), 1);
          const startDate = intent.examDate === tomorrow ? today() : tomorrow;
          const r = await api.proposePlan(intent.subject._id, intent.days, intent.time, startDate, intent.examDate ? { examDate: intent.examDate } : {});
          const notes = [intent.capped && `Plans are limited to ${intent.capped} days.`, r.trimmedToExam && "I shortened it so it ends before your exam."].filter(Boolean).join(" ");
          setPend({ kind: "add", items: r.events });
          say({ text: `Here is a ${r.events.length}-day plan for ${intent.subject.name} (weak topics come first):\n${list(r.events)}${notes ? "\n" + notes : ""}`, prop: true });
          break;
        }
        case "exam":
        case "add":
          setPend({ kind: "add", items: [intent.event] });
          say({ text: `${intent.type === "exam" ? "Add this exam?" : "Add this to your calendar?"}\n${list([intent.event])}`, prop: true });
          break;
        case "move": {
          const rangeFrom = intent.fromDate || addDays(today(), -7);
          const rangeTo = intent.fromDate || addDays(today(), 60);
          const all = await api.events(rangeFrom, rangeTo);
          const match = findMatchingEvent(all, intent);
          if (!match) {
            say({ text: "I couldn't find a matching event on your calendar. Try naming the subject or date." });
            break;
          }
          const patch = {
            ...(intent.toDate && { date: intent.toDate }),
            ...(intent.toTime && { time: intent.toTime }),
          };
          const preview = { ...match, ...patch };
          setPend({ kind: "move", items: [match], patch });
          say({ text: `Update this event?\nFrom: ${list([match])}\nTo: ${list([preview])}`, prop: true });
          break;
        }
        case "delete": {
          const from = intent.date || today();
          const to = intent.date || addDays(today(), 60);
          const all = await api.events(from, to);
          const match = findMatchingEvent(all, intent);
          if (!match) {
            say({ text: "I couldn't find a matching event to remove. Try specifying its date or subject." });
            break;
          }
          setPend({ kind: "delete", items: [match] });
          say({ text: `Remove this event from your calendar?\n${list([match])}`, prop: true });
          break;
        }
        default: {
          // Stream progressive tokens via SSE
          const placeholderIdx = msgsRef.current.length + 1;
          let streamed = "";
          say({ ai: true, text: "Thinking…", streaming: true });
          try {
            const r = await api.askStream(question, intent.subject && intent.subject._id, mode, history, (delta) => {
              streamed += delta;
              setMsgs((prev) => prev.map((m, idx) => (idx === prev.length - 1 && m.streaming ? { ...m, text: streamed } : m)));
            });
            if (r.billing) onBillingChange?.(r.billing);
            const sources = r.from === "notes" ? r.sources || [] : [];
            setMsgs((prev) => prev.map((m, idx) => (idx === prev.length - 1 && m.streaming ? {
              ai: r.from !== "none",
              text: r.answer || streamed,
              gen: r.from === "general",
              note: r.note,
              src: r.from === "general" ? "General knowledge, not from your notes" : undefined,
              sources: sources.map((s) => ({ n: s.n, line: srcLine(s) })),
            } : m)));
          } catch (err) {
            // Remove streaming placeholder
            setMsgs((prev) => prev.filter((m, idx) => !(idx === prev.length - 1 && m.streaming)));
            if (err.code === "SUBSCRIPTION_REQUIRED" || err.status === 402) {
              setPaywall(true);
              if (err.billing) onBillingChange?.(err.billing);
            }
            if (err.billing) onBillingChange?.(err.billing);
            throw err;
          }
          void placeholderIdx;
        }
      }
    } catch (e) {
      say({ text: e.message });
    } finally {
      setBusy(false);
      lock.current = false;
    }
  }

  const confirming = useRef(false);
  async function confirm() {
    if (confirming.current || !pend) return;
    confirming.current = true;
    const action = pend;
    setPend(null);
    try {
      if (action.kind === "add") {
        await api.addEvents(action.items);
        say({ text: `Done. ${action.items.length} item(s) added to your calendar.` });
      } else if (action.kind === "move") {
        await api.updateEvent(action.items[0]._id, action.patch);
        say({ text: `Done. Updated “${action.items[0].title}” on your calendar.` });
      } else if (action.kind === "delete") {
        await api.deleteEvent(action.items[0]._id);
        say({ text: `Done. Removed “${action.items[0].title}” from your calendar.` });
      }
    } catch (e) {
      say({ text: e.message });
      setPend(action);
    } finally {
      confirming.current = false;
    }
  }
  const clear = () => { setPend(null); setPaywall(false); setMsgs([WELCOME]); };

  const confirmLabel = pend?.kind === "delete" ? "Delete event" : pend?.kind === "move" ? "Save change" : "Add to calendar";

  return (
    <div className="card">
      {billing && (
        <div className="row" style={{ justifyContent: "space-between", marginBottom: 10, fontSize: 13 }}>
          <span className="mut">
            {billing.aiEnabled
              ? `${billing.effectiveTier === "pro" ? "Pacely Pro" : `Free Trial (${billing.trialDaysLeft}d left)`} · ${billing.usage.remainingToday}/${billing.limits.daily} AI questions left today (${billing.limits.rpm}/min)`
              : "Your 15-day free trial has ended."}
          </span>
          <button className="clr" onClick={() => go?.("billing")}>{billing.effectiveTier === "pro" ? "Plan & usage" : "Upgrade — $4/mo"}</button>
        </div>
      )}
      {paywall && (
        <div className="tier-box pro" style={{ marginBottom: 12 }}>
          <div className="row" style={{ justifyContent: "space-between" }}>
            <span><b>Unlock Pacely Pro ($4/month)</b> — 300 AI questions/day &amp; 30 req/min burst limit.</span>
            <button className="b" onClick={() => go?.("billing")}>Subscribe now</button>
          </div>
        </div>
      )}
      <div id="msgs" ref={box}>
        {msgs.map((m, i) => (
          <div key={i} className={`m ${m.u ? "u" : ""}`} style={m.u ? { whiteSpace: "pre-wrap" } : undefined}>
            {m.u ? m.text : <Md text={m.text} />}
            {m.src && <div className="src">{m.src}</div>}
            {m.sources?.length > 0 && <div className="src">{m.sources.map((s) => <div key={s.n}>{`Source${m.sources.length > 1 ? ` [${s.n}]` : ""}: ${s.line}`}</div>)}</div>}
            {m.note && <div className="src">{m.note}</div>}
            {pend && i === msgs.length - 1 && (
              <div className="row" style={{ marginTop: 8 }}>
                <button className="b" onClick={confirm}>{confirmLabel}</button>
                <button className="gh" onClick={() => { setPend(null); say({ text: "Cancelled. Nothing changed." }); }}>Cancel</button>
              </div>
            )}
          </div>
        ))}
        {busy && !msgs.some((m) => m.streaming) && <div className="m mut">Thinking…</div>}
      </div>
      <div className="row" style={{ justifyContent: "space-between", margin: "10px 0" }}>
        <div className="tabs" style={{ flex: "1 1 320px", maxWidth: 420 }} role="group" aria-label="Answer source">
          {[["auto", "Notes, then general"], ["notes", "My notes only"], ["general", "General chat"]].map(([k, l]) => <button key={k} className={mode === k ? "on" : ""} onClick={() => setMode(k)}>{l}</button>)}
        </div>
        <button className="clr" onClick={clear}>Clear chat</button>
      </div>
      <div className="row" style={{ margin: "10px 0" }}>{EXAMPLES.map((x) => <button key={x} className="gh" disabled={busy} onClick={() => send(x)}>{x}</button>)}</div>
      <div className="row"><input style={{ flex: 1, minWidth: 200 }} placeholder="Ask a question, plan your week, or reschedule an event" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.nativeEvent.isComposing) send(); }} /><button className="b" disabled={busy} onClick={() => send()}>Send</button></div>
    </div>
  );
}
