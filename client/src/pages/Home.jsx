import { useEffect } from "react";

const I = {
  chat: <path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.5A8 8 0 1 1 21 12z" />,
  doc: <><path d="M7 3h7l4 4v14H7z" /><path d="M14 3v4h4M10 12h5M10 16h5" /></>,
  quiz: <><circle cx="12" cy="12" r="9" /><path d="M8 12.5l2.7 2.7L16 9.5" /></>,
  cal: <><rect x="4" y="5" width="16" height="15" rx="3" /><path d="M4 10h16M9 3v4M15 3v4" /></>,
  spark: <path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z" />,
  chart: <path d="M5 20V10M12 20V4M19 20v-7" />,
};
const Ico = ({ n }) => <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">{I[n]}</svg>;

const FEATURES = [
  ["ask", "Ask your notes", "Answers come from your files, with the topic they were found under. If it is not in your notes, Pacely says so.", "chat", "c7", "#0071e3,#5e5ce6"],
  ["mat", "Instant summaries", "A long chapter becomes a short revision list.", "doc", "c5", "#ff9f0a,#ff375f"],
  ["quiz", "Quizzes from your notes", "Wrong answers mark your weak topics.", "quiz", "c4", "#30d158,#00c7be"],
  ["cal", "A calendar that keeps up", "Plan by day or month and rescue missed tasks.", "cal", "c4", "#bf5af2,#5e5ce6"],
  ["today", "Daily tracking", "Timer, goal ring, streak and a 12-week heatmap.", "chart", "c4", "#64d2ff,#0071e3"],
];
const STEPS = [["Add your notes", "Upload PDFs or paste text, grouped by subject."], ["Ask and practise", "Chat, summarise and take quizzes to find what you forget."], ["Plan and track", "Let Pacely schedule revision, then log your study time."]];
const PILLS = [["Tue Normalization", "#0071e3"], ["Wed Transactions", "#ff9f0a"], ["Thu Revision", "#30d158"], ["Fri Practice", "#bf5af2"], ["Sat Mock quiz", "#ff375f"]];

export default function Home({ go }) {
  useEffect(() => {
    const els = document.querySelectorAll(".rv");
    if (!("IntersectionObserver" in window)) return els.forEach((x) => x.classList.add("in"));
    const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); } }), { threshold: 0.12 });
    els.forEach((x) => io.observe(x));
    return () => io.disconnect();
  }, []);

  return (
    <>
      <section className="hero">
        <h1>Your notes.<span>Your pace.</span></h1>
        <p className="lead">Pacely answers from your own material, quizzes you on what you forget, and plans every day until the exam.</p>
        <div className="row"><button className="b" onClick={() => go("today", "up")}>Get started</button><button className="gh" onClick={() => go("ask", "in")}>Try the chatbot</button></div>
        <div className="win">
          <div className="tb"><i /><i /><i /><span>Ask Pacely</span></div>
          <div className="wb">
            <div className="m u" style={{ alignSelf: "flex-end", animationDelay: ".8s" }}>What is a deadlock?</div>
            <div className="m" style={{ animationDelay: "1.8s" }}>A deadlock occurs when a set of processes wait forever for resources held by each other.<div className="src">Source: OS notes › Deadlock</div></div>
            <div className="m u" style={{ alignSelf: "flex-end", animationDelay: "3s" }}>Plan 5 days for my DBMS exam</div>
            <div className="m" style={{ animationDelay: "4.1s" }}>Done. I added 5 sessions, weakest topics first.<div>{PILLS.map(([t, c]) => <span key={t} className="pill" style={{ background: c }}>{t}</span>)}</div></div>
          </div>
        </div>
      </section>
      <h2 className="sec rv">Everything you need to prepare.</h2>
      <p className="sub rv">Notes, practice and planning in one calm place.</p>
      <div className="bento">
        {FEATURES.map(([k, t, d, ic, size, grad], i) => (
          <button key={t} className={`card tile rv ${size}`} style={{ transitionDelay: `${i * 70}ms` }} onClick={() => go(k)}>
            <span className="ic" style={{ background: `linear-gradient(135deg,${grad})` }}><Ico n={ic} /></span><h3>{t}</h3><p>{d}</p>
          </button>
        ))}
        <button className="card tile hot rv c12" onClick={() => go("ask")}><span className="ic"><Ico n="spark" /></span><h3>Plan by chatting.</h3><p>Say “5-day plan for DBMS” or “add OS revision tomorrow at 6 pm”. Pacely shows the plan and only saves it when you confirm.</p></button>
      </div>
      <h2 className="sec rv">How it works.</h2>
      <div className="g" style={{ marginTop: 30 }}>{STEPS.map(([t, d], i) => <div key={t} className="step rv" style={{ transitionDelay: `${i * 90}ms` }}><b>{i + 1}</b><h2>{t}</h2><span className="mut">{d}</span></div>)}</div>
      <div className="cta rv"><h2>Start with your first week.</h2><button className="b" onClick={() => go("today", "up")}>Get started</button></div>
    </>
  );
}
