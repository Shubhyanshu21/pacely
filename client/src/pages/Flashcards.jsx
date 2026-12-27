import { useCallback, useEffect, useState } from "react";
import { api } from "../api";
import { today } from "../util";

export default function Flashcards() {
  const t = today();
  const [subs, setSubs] = useState([]);
  const [sid, setSid] = useState("");
  const [cards, setCards] = useState([]);
  const [dueOnly, setDueOnly] = useState(true);
  const [reviewIdx, setReviewIdx] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [reviewing, setReviewing] = useState(false);
  const [front, setFront] = useState("");
  const [back, setBack] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");

  const load = useCallback(async (subject = sid, onlyDue = dueOnly) => {
    try {
      const list = await api.flashcards(subject || undefined, onlyDue, t);
      setCards(list);
      setReviewIdx(0);
      setFlipped(false);
    } catch (e) { setErr(e.message); }
  }, [sid, dueOnly, t]);

  useEffect(() => {
    api.subjects().then((s) => {
      setSubs(s);
      const first = s[0]?._id || "";
      setSid(first);
      load(first, dueOnly);
    }).catch((e) => setErr(e.message));
  }, []);

  useEffect(() => { if (sid || !subs.length) load(sid, dueOnly); }, [sid, dueOnly]);

  async function generate() {
    if (!sid || busy) return;
    setBusy(true); setErr(""); setMsg("");
    try {
      const r = await api.generateFlashcards(sid, 6, t);
      setMsg(r.created?.length ? `Created ${r.created.length} new flashcard(s) from your notes.` : (r.message || "Deck is up to date."));
      await load(sid, dueOnly);
    } catch (e) { setErr(e.message); }
    finally { setBusy(false); }
  }

  async function addCard() {
    if (!sid || !front.trim() || !back.trim() || busy) return;
    setBusy(true); setErr(""); setMsg("");
    try {
      await api.addFlashcard(sid, front.trim(), back.trim(), "Custom", t);
      setFront(""); setBack("");
      setMsg("Flashcard added.");
      await load(sid, dueOnly);
    } catch (e) { setErr(e.message); }
    finally { setBusy(false); }
  }

  async function rate(rating) {
    const card = cards[reviewIdx];
    if (!card || busy) return;
    setBusy(true); setErr("");
    try {
      await api.reviewFlashcard(card._id, rating, t);
      setFlipped(false);
      if (reviewIdx + 1 >= cards.length) {
        setReviewing(false);
        setMsg("Review session complete! Cards are scheduled with SM-2.");
        await load(sid, dueOnly);
      } else {
        setReviewIdx(reviewIdx + 1);
      }
    } catch (e) { setErr(e.message); }
    finally { setBusy(false); }
  }

  async function remove(id) {
    setErr("");
    try { await api.deleteFlashcard(id); await load(sid, dueOnly); }
    catch (e) { setErr(e.message); }
  }

  if (reviewing && cards[reviewIdx]) {
    const c = cards[reviewIdx];
    return (
      <div className="card ctr">
        <div className="row" style={{ justifyContent: "space-between", marginBottom: 14 }}>
          <span className="mut">Card {reviewIdx + 1} of {cards.length} · {c.topic}</span>
          <button className="gh" onClick={() => setReviewing(false)}>Exit</button>
        </div>
        <button className="flashcard" onClick={() => setFlipped(!flipped)} aria-label="Flip flashcard">
          <div className="mut" style={{ marginBottom: 10 }}>{flipped ? "Answer" : "Question"} (click to flip)</div>
          <div style={{ fontSize: 22, fontWeight: 600, whiteSpace: "pre-wrap" }}>{flipped ? c.back : c.front}</div>
        </button>
        {flipped && (
          <div className="row" style={{ justifyContent: "center", marginTop: 18 }}>
            <button className="clr" disabled={busy} onClick={() => rate(0)}>Again (1d)</button>
            <button className="gh" disabled={busy} onClick={() => rate(1)}>Hard</button>
            <button className="b" disabled={busy} onClick={() => rate(2)}>Good</button>
            <button className="gh" style={{ color: "var(--ok)" }} disabled={busy} onClick={() => rate(3)}>Easy</button>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="g">
      <div className="card">
        <h2>Spaced repetition deck</h2>
        <p className="mut">Auto-generate cards from your notes or add your own. Pacely schedules reviews with SM-2 so you study what you’re about to forget.</p>
        {subs.length === 0 ? <p className="mut">Create a subject in Materials first.</p> : (
          <>
            <div className="row" style={{ marginBottom: 12 }}>
              <select value={sid} onChange={(e) => setSid(e.target.value)}>
                {subs.map((s) => <option key={s._id} value={s._id}>{s.name}</option>)}
              </select>
              <button className="b" disabled={busy || !sid} onClick={generate}>Generate from notes</button>
            </div>
            <h3>Add custom card</h3>
            <input style={{ width: "100%", marginBottom: 8 }} placeholder="Front (question or term)" value={front} onChange={(e) => setFront(e.target.value)} />
            <textarea style={{ minHeight: 80 }} placeholder="Back (answer or definition)" value={back} onChange={(e) => setBack(e.target.value)} />
            <button className="gh" disabled={busy || !front.trim() || !back.trim()} onClick={addCard}>Add card</button>
          </>
        )}
        {err && <p className="late" role="alert">{err}</p>}
        {msg && <p style={{ color: "var(--ok)" }}>{msg}</p>}
      </div>

      <div className="card">
        <div className="row" style={{ justifyContent: "space-between", marginBottom: 12 }}>
          <h2 style={{ margin: 0 }}>{dueOnly ? "Due today" : "All cards"} ({cards.length})</h2>
          <div className="row">
            <label className="mut row" style={{ gap: 6 }}><input type="checkbox" checked={dueOnly} onChange={(e) => setDueOnly(e.target.checked)} /> Due only</label>
            <button className="b" disabled={!cards.length} onClick={() => { setReviewIdx(0); setFlipped(false); setReviewing(true); }}>Review</button>
          </div>
        </div>
        {cards.length === 0 ? (
          <p className="mut">{dueOnly ? "All caught up! No cards due today." : "No flashcards yet. Generate some from your notes."}</p>
        ) : (
          cards.slice(0, 20).map((c) => (
            <div key={c._id} className="task">
              <span>
                <b>{c.front}</b>
                <div className="mut">{c.topic} · due {c.dueDate}</div>
              </span>
              <button className="gh" aria-label="Delete card" onClick={() => remove(c._id)}>✕</button>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
