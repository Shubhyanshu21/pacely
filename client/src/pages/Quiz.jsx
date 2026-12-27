import { useEffect, useRef, useState } from "react";
import { api } from "../api";

export default function Quiz({ go }) {
  const [subs, setSubs] = useState([]);
  const [sid, setSid] = useState("");
  const [qs, setQs] = useState(null);
  const [i, setI] = useState(0);
  const [pick, setPick] = useState(null);
  const [score, setScore] = useState(0);
  const [weak, setWeak] = useState([]);
  const [err, setErr] = useState("");
  const [saved, setSaved] = useState(false);
  const saving = useRef(false);

  useEffect(() => { api.subjects().then((s) => { setSubs(s); setSid(s[0]?._id || ""); }).catch((e) => setErr(e.message)); }, []);

  async function start() {
    setErr(""); setSaved(false);
    try { setQs((await api.newQuiz(sid)).questions); setI(0); setPick(null); setScore(0); setWeak([]); } catch (e) { setErr(e.message); }
  }
  function choose(o) {
    if (pick !== null) return;
    const q = qs[i]; setPick(o);
    if (o === q.answer) setScore((s) => s + 1); else setWeak((w) => (w.includes(q.topic) ? w : [...w, q.topic]));
  }
  async function saveResult() {
    if (saving.current || saved) return;
    saving.current = true; setErr("");
    try { await api.saveQuiz(sid, score, qs.length, weak); setSaved(true); }
    catch (e) { setErr(e.message); }
    finally { saving.current = false; }
  }
  async function next() {
    if (saving.current) return;
    if (i + 1 >= qs.length) await saveResult();
    setPick(null); setI(i + 1);
  }

  if (!qs) return (
    <div className="card"><h2>Practice quiz</h2><p className="mut">Fill-in-the-blank questions generated from your notes. Wrong answers mark topics as weak so the planner can prioritise them.</p>
      {err && <p className="late" role="alert">{err}</p>}
      <div className="row"><select value={sid} onChange={(e) => setSid(e.target.value)}>{subs.map((s) => <option key={s._id} value={s._id}>{s.name}</option>)}</select><button className="b" disabled={!sid} onClick={start}>Start practice quiz</button></div></div>
  );
  if (i >= qs.length) return (
    <div className="card"><h2>Score: {score} / {qs.length}</h2><p>{weak.length ? `Revise: ${weak.join(", ")}` : "No weak topics this time."}</p>
      {err && <p className="late" role="alert">Couldn't save your score: {err}</p>}
      <div className="row">{err && !saved && <button className="gh" onClick={saveResult}>Retry save</button>}<button className="b" onClick={() => { setErr(""); setQs(null); }}>New quiz</button><button className="gh" onClick={() => go("ask")}>Plan revision</button></div></div>
  );
  const q = qs[i];
  return (
    <div className="card"><div className="mut">Question {i + 1} of {qs.length}{qs.length < 5 ? " (add more notes for up to 5)" : ""}</div><h2>{q.question}</h2>
      {q.options.map((o) => <button key={o} className={`opt ${pick !== null ? (o === q.answer ? "ok" : o === pick ? "no" : "") : ""}`} onClick={() => choose(o)}>{o}</button>)}
      {pick !== null && <><p className="mut">{pick === q.answer ? "Correct." : "Not quite."} From your notes ({q.topic}): {q.explanation}</p><button className="b" onClick={next}>{i + 1 < qs.length ? "Next question" : "See score"}</button></>}
    </div>
  );
}
