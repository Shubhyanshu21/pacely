import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../api";
import { p2, today, addDays, fd } from "../util";

export default function Today({ user, go }) {
  const t = today();
  const [d, setD] = useState({ subjects: [], stats: null, tasks: [], exams: [], quiz: [], dueCards: 0 });
  const [subj, setSubj] = useState("");
  const [run, setRun] = useState(null);
  const [sec, setSec] = useState(0);
  const [pomo, setPomo] = useState(false);
  const [goal, setGoal] = useState(user.goalMinutes);
  const [err, setErr] = useState("");
  const [note, setNote] = useState("");

  const load = useCallback(async () => {
    try {
      const [subjects, stats, tasks, exams, quiz, cards] = await Promise.all([
        api.subjects(), api.stats(t), api.events(t, t), api.events(t, addDays(t, 365)), api.quizSummary(),
        api.dueFlashcards(t).catch(() => ({ due: 0 })),
      ]);
      setD({ subjects, stats, tasks: tasks.filter((e) => !e.exam), exams: exams.filter((e) => e.exam), quiz, dueCards: cards.due || 0 });
      setSubj((c) => c || subjects[0]?._id || "");
      setGoal(stats.goalMinutes);
    } catch (e) { setErr(e.message); }
  }, [t]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { if (!run) return; const i = setInterval(() => setSec(Math.floor((Date.now() - run) / 1000)), 500); return () => clearInterval(i); }, [run]);

  const stop = useCallback(async () => {
    if (!run) return;
    const rawSec = Math.floor((Date.now() - run) / 1000);
    const s = Math.min(86400, rawSec);
    setRun(null); setSec(0); setErr(""); setNote("");
    if (s >= 1) {
      try {
        await api.logSession(subj || undefined, s, t);
        if (rawSec > 86400) setNote("Session capped at 24 hours and saved.");
        else if (s < 30) setNote(`Saved ${s}s session (under 1 min rounds to 0m on the ring).`);
      } catch (e) { setErr(e.message); }
      load();
    }
  }, [run, subj, t, load]);
  const stopRef = useRef(stop);
  stopRef.current = stop;
  useEffect(() => { if (run && pomo && sec >= 1500) stopRef.current(); }, [run, pomo, sec]);
  const toggle = async (e) => { setErr(""); try { await api.updateEvent(e._id, { done: !e.done }); load(); } catch (err) { setErr(err.message); } };
  const saveGoal = async (v) => {
    if (String(v).trim() === "") return;
    const prev = goal;
    const g = Math.min(1440, Math.max(10, Math.round(+v) || prev));
    setGoal(g); setErr("");
    try { await api.updateMe({ goalMinutes: g }); load(); } catch (e) { setGoal(prev); setErr(e.message); }
  };

  const { subjects, stats, tasks, exams, quiz } = d;
  const activeGoal = stats?.goalMinutes || goal;
  const min = stats?.today || 0, pct = Math.min(1, min / activeGoal);
  const hr = new Date().getHours(), greet = hr < 12 ? "Good morning" : hr < 18 ? "Good afternoon" : "Good evening";
  const week = stats?.weekBySubject || {}, mx = Math.max(1, ...Object.values(week));
  const cells = Array.from({ length: 84 }, (_, i) => { const day = addDays(t, i - 83), m = stats?.days?.[day] || 0, l = Math.min(1, m / activeGoal); return <i key={day} title={`${day}: ${Math.round(m)} min`} style={l ? { background: "var(--acc)", opacity: 0.25 + l * 0.75 } : undefined} />; });
  const sk = stats?.streak || 0;

  return (
    <>
      <div className="ph"><h1>{greet}, {user.name.split(" ")[0]}</h1><p>{new Date().toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long" })}</p></div>
      {err && <p className="late" role="alert">{err}</p>}
      <div className="bento">
        <div className="card c5"><h2>Focus timer</h2><div className="clock">{p2(Math.floor(sec / 60))}:{p2(sec % 60)}</div>
          <div className="row"><select value={subj} disabled={!subjects.length} onChange={(e) => setSubj(e.target.value)}>{subjects.length ? subjects.map((s) => <option key={s._id} value={s._id}>{s.name}</option>) : <option value="">No subjects yet</option>}</select>
            <button className="b" onClick={run ? stop : () => { setNote(""); setRun(Date.now()); setSec(0); }}>{run ? "Stop and save" : "Start"}</button></div>
          <label className="mut row" style={{ marginTop: 12 }}><input type="checkbox" checked={pomo} onChange={(e) => setPomo(e.target.checked)} /> Stop after 25 minutes</label>
          {note && <p className="mut" style={{ margin: "8px 0 0" }}>{note}</p>}</div>
        <div className="card c4 ctr"><h2>Daily goal</h2><div className="ringw"><svg viewBox="0 0 140 140"><circle className="rbg" cx="70" cy="70" r="60" /><circle className="rfg" cx="70" cy="70" r="60" style={{ "--off": 377 * (1 - pct) }} /></svg><div className="rc"><b>{min}</b><span>of {goal} min</span></div></div></div>
        <div className="card c3 ctr"><h2>Streak</h2><div className="big">{sk}</div><div className="mut">day{sk === 1 ? "" : "s"} in a row</div>
          <label className="mut" style={{ display: "block", marginTop: 12 }}>Goal <input type="number" min="10" max="1440" step="10" defaultValue={goal} key={goal} style={{ width: 76 }} onBlur={(e) => +e.target.value !== goal && saveGoal(e.target.value)} /> min</label></div>
        <div className="card c7"><h2>Today’s tasks</h2>{tasks.length ? tasks.map((e) => (
          <div key={e._id} className={`task ${e.done ? "done" : ""}`}><input type="checkbox" checked={e.done} onChange={() => toggle(e)} /><span>{e.title} <small className="mut">{e.time || ""} {e.duration}m</small></span></div>
        )) : <p className="mut">No tasks today. Ask Pacely to plan your week.</p>}</div>
        <div className="card c5"><h2>Exams</h2>{exams.length ? exams.map((e) => { const diff = Math.round((new Date(e.date) - new Date(t)) / 864e5); return <div key={e._id} className="task"><span>{e.title}<div className="mut">{fd(e.date)}</div></span><b>{diff === 0 ? "Today" : `${diff} day${diff === 1 ? "" : "s"}`}</b></div>; }) : <p className="mut">No exams yet. Say “my DBMS exam is on 20 December”.</p>}</div>
        <div className="card c7"><h2>Last 12 weeks</h2><div className="heat">{cells}</div></div>
        <div className="card c5"><h2>This week</h2>{subjects.length ? subjects.map((s) => <div key={s._id} className="bar"><span>{s.name}</span><b style={{ width: `${((week[s._id] || 0) / mx) * 100}%`, background: s.color }} /><em>{Math.round(week[s._id] || 0)}m</em></div>) : <p className="mut">Add a subject in Materials to track weekly study time.</p>}</div>
        <div className="card c12"><div className="row" style={{ justifyContent: "space-between", marginBottom: 8 }}><h2 style={{ margin: 0 }}>Quiz progress</h2><button className="gh" onClick={() => go?.("cards")}>{d.dueCards > 0 ? `${d.dueCards} flashcard${d.dueCards === 1 ? "" : "s"} due` : "Flashcards"}</button></div>{quiz.length ? quiz.map((q) => <div key={q.subject} className="task"><span><span className="dot" style={{ background: subjects.find((s) => s._id === q.subject)?.color }} /> {subjects.find((s) => s._id === q.subject)?.name || "Subject"}: average {q.averagePercent}%{q.weakTopics.length > 0 && <div className="mut">Weak: {q.weakTopics.join(", ")}</div>}</span></div>) : <p className="mut">Take a quiz to see scores and weak topics.</p>}</div>
      </div>
    </>
  );
}
