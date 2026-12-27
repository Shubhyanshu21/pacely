import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../api";
import { today, p2, fd } from "../util";

export default function Calendar() {
  const [cur, setCur] = useState(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); });
  const [sel, setSel] = useState(today());
  const [events, setEvents] = useState([]);
  const [subs, setSubs] = useState([]);
  const [f, setF] = useState({ title: "", subject: "", time: "18:00", duration: 60, exam: false });
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const y = cur.getFullYear(), m = cur.getMonth(), n = new Date(y, m + 1, 0).getDate(), first = cur.getDay();
  const from = `${y}-${p2(m + 1)}-01`, to = `${y}-${p2(m + 1)}-${p2(n)}`;

  const load = useCallback(() => api.events(from, to).then(setEvents).catch((e) => setErr(e.message)), [from, to]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { api.subjects().then((s) => { setSubs(s); setF((c) => ({ ...c, subject: s[0]?._id || "" })); }).catch((e) => setErr(e.message)); }, []);

  const color = (e) => (e.exam ? "var(--bad)" : subs.find((s) => s._id === e.subject)?.color || "#888");
  const act = (fn) => async () => {
    if (busyRef.current) return;
    busyRef.current = true; setBusy(true); setErr("");
    try { await fn(); await load(); } catch (e) { setErr(e.message); }
    finally { busyRef.current = false; setBusy(false); }
  };
  const day = events.filter((e) => e.date === sel);
  const add = act(async () => {
    if (!f.title.trim()) return;
    const dur = f.exam ? 0 : Math.min(1440, Math.max(10, Math.round(+f.duration) || 60));
    await api.addEvent({ title: f.title.trim(), subject: f.subject || undefined, date: sel, time: f.exam || !f.time ? undefined : f.time, duration: dur, exam: f.exam });
    setF((c) => ({ ...c, title: "" }));
  });

  return (
    <div className="g">
      <div className="card">
        <div className="row" style={{ justifyContent: "space-between", marginBottom: 10 }}>
          <button className="gh" aria-label="Previous month" onClick={() => setCur(new Date(y, m - 1, 1))}>‹</button>
          <h2 style={{ margin: 0 }}>{cur.toLocaleDateString("en-IN", { month: "long", year: "numeric" })}</h2>
          <button className="gh" aria-label="Next month" onClick={() => setCur(new Date(y, m + 1, 1))}>›</button>
        </div>
        <div className="cal">
          {["S", "M", "T", "W", "T", "F", "S"].map((d, i) => <div key={i} className="h">{d}</div>)}
          {Array.from({ length: first }, (_, i) => <div key={"b" + i} />)}
          {Array.from({ length: n }, (_, k) => { const ds = `${y}-${p2(m + 1)}-${p2(k + 1)}`; return (
            <button key={ds} className={`day ${ds === today() ? "t" : ""} ${ds === sel ? "s" : ""}`} onClick={() => setSel(ds)}><b>{k + 1}</b>
              <div>{events.filter((e) => e.date === ds).slice(0, 4).map((e) => <span key={e._id} className="dot" style={{ background: color(e), opacity: e.done ? 0.35 : 1 }} />)}</div></button>); })}
        </div>
      </div>
      <div className="card">
        <div className="row" style={{ justifyContent: "space-between" }}>
          <h2 style={{ margin: 0 }}>{fd(sel)}</h2>
          <button className="gh" style={{ padding: "5px 12px", fontSize: 13 }} onClick={() => api.exportIcs().catch((e) => setErr(e.message))}>Export .ics</button>
        </div>
        {err && <p className="late" role="alert">{err}</p>}
        {day.length ? day.map((e) => { const late = e.date < today() && !e.done && !e.exam; return (
          <div key={e._id} className={`task ${e.done ? "done" : ""}`}>
            {e.exam ? <span className="dot" style={{ background: "var(--bad)" }} /> : <input type="checkbox" checked={e.done} onChange={act(() => api.updateEvent(e._id, { done: !e.done }))} />}
            <span>{e.title} {!e.exam && <small className="mut">{e.time || ""} {e.duration}m</small>} {late && <i className="tag">missed</i>}</span>
            {late && <button className="gh" onClick={act(() => api.updateEvent(e._id, { date: today() }))}>Move to today</button>}
            <button className="gh" aria-label="Delete" onClick={act(() => api.deleteEvent(e._id))}>✕</button></div>); }) : <p className="mut">Nothing planned. Add a task below or ask Pacely.</p>}
        <h3>Add task</h3>
        <div className="row"><input placeholder="Task title" style={{ flex: 1 }} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} onKeyDown={(e) => e.key === "Enter" && add()} />
          <select value={f.subject} onChange={(e) => setF({ ...f, subject: e.target.value })}>{subs.map((s) => <option key={s._id} value={s._id}>{s.name}</option>)}</select></div>
        <div className="row" style={{ marginTop: 8 }}><input type="time" value={f.time} onChange={(e) => setF({ ...f, time: e.target.value })} /><label className="mut row" style={{ gap: 6 }}><input type="number" min="10" max="1440" step="10" style={{ width: 80 }} aria-label="Minutes" value={f.duration} onChange={(e) => setF({ ...f, duration: e.target.value })} /><span>min</span></label>
          <label className="mut row" style={{ gap: 6 }}><input type="checkbox" checked={f.exam} onChange={(e) => setF({ ...f, exam: e.target.checked })} /> Exam</label><button className="b" disabled={busy || !f.title.trim()} onClick={add}>Add</button></div>
      </div>
    </div>
  );
}
