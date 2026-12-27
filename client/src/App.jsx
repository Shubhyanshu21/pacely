import { useEffect, useState } from "react";
import { api, hasToken } from "./api";
import Logo from "./Logo.jsx";
import Home from "./pages/Home.jsx";
import Auth from "./pages/Auth.jsx";
import Today from "./pages/Today.jsx";
import Materials from "./pages/Materials.jsx";
import Ask from "./pages/Ask.jsx";
import Quiz from "./pages/Quiz.jsx";
import Flashcards from "./pages/Flashcards.jsx";
import Calendar from "./pages/Calendar.jsx";
import Billing from "./pages/Billing.jsx";
import Settings from "./pages/Settings.jsx";
import Legal from "./pages/Legal.jsx";

const TABS = [
  ["home", "Home"],
  ["today", "Today"],
  ["mat", "Materials"],
  ["ask", "Ask"],
  ["cards", "Cards"],
  ["quiz", "Quiz"],
  ["cal", "Calendar"],
];
const TITLES = {
  mat: ["Materials", "Add, search, edit, and summarize notes by subject."],
  ask: ["Ask Pacely", "Streaming answers, planning, and event edits in one conversation."],
  cards: ["Flashcards", "Spaced repetition powered by SM-2 scheduling."],
  quiz: ["Quiz", "Practise from your own notes and spot weak topics."],
  cal: ["Calendar", "Plan your study days, exams, and export to .ics."],
  billing: ["Plan & Billing", "15-day free AI trial, then $4/month for Pacely Pro."],
  settings: ["Settings", "Manage your profile, password, plan, and data."],
};
const PUBLIC_TABS = new Set(["home", "auth", "privacy", "terms"]);

export default function App() {
  const [user, setUser] = useState(null);
  const [billing, setBilling] = useState(null);
  const [tab, setTab] = useState("home");
  const [mode, setMode] = useState("in");
  const [booting, setBooting] = useState(hasToken());
  const [bootErr, setBootErr] = useState("");
  const [theme, setTheme] = useState(() => {
    try { return localStorage.getItem("pacely_theme") || ""; } catch { return ""; }
  });

  useEffect(() => {
    if (theme === "dark" || theme === "light") document.documentElement.dataset.theme = theme;
    else delete document.documentElement.dataset.theme;
    try { theme ? localStorage.setItem("pacely_theme", theme) : localStorage.removeItem("pacely_theme"); } catch { /* ignore */ }
  }, [theme]);

  const toggleTheme = () => {
    const sysDark = window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;
    const isDark = theme ? theme === "dark" : sysDark;
    setTheme(isDark ? "light" : "dark");
  };
  const isDark = theme ? theme === "dark" : (typeof window !== "undefined" && window.matchMedia?.("(prefers-color-scheme: dark)").matches);

  const loadMe = () => {
    setBootErr("");
    setBooting(true);
    api.me()
      .then((d) => {
        setUser(d.user);
        setBilling(d.user.billing || null);
        const params = new URLSearchParams(window.location.search);
        setTab(params.get("billing") ? "billing" : "today");
      })
      .catch((e) => { if (e.status !== 401) setBootErr(e.message || "Can't reach the server."); })
      .finally(() => setBooting(false));
  };

  useEffect(() => {
    if (hasToken()) loadMe();
    const out = () => { setUser(null); setBilling(null); setBootErr(""); setTab("home"); };
    window.addEventListener("pacely:logout", out);
    return () => window.removeEventListener("pacely:logout", out);
  }, []);

  const go = (t, m) => {
    if (m) setMode(m);
    setTab(!PUBLIC_TABS.has(t) && !user ? "auth" : t);
    window.scrollTo(0, 0);
  };
  const signedIn = (u) => { setUser(u); setBilling(u.billing || null); setTab("today"); window.scrollTo(0, 0); };
  const logout = () => { api.logout(); setUser(null); setBilling(null); setTab("home"); };

  if (booting) return null;
  const head = TITLES[tab];
  const b = billing || user?.billing;
  const pillText = b ? (b.effectiveTier === "pro" ? "Pro" : b.effectiveTier === "trial" ? `Trial · ${b.trialDaysLeft}d` : "Upgrade") : "";

  return (
    <>
      <header>
        <button className="logo" onClick={() => go("home")} aria-label="Pacely home"><Logo />Pacely</button>
        <nav id="nav">{(user ? TABS : TABS.slice(0, 1)).map(([k, l]) => <button key={k} className={tab === k ? "on" : ""} onClick={() => go(k)}>{l}</button>)}</nav>
        <div className="row" style={{ gap: 8, flexWrap: "nowrap" }}>
          <button className="icon-btn" onClick={toggleTheme} aria-label={isDark ? "Switch to light mode" : "Switch to dark mode"} title={isDark ? "Light mode" : "Dark mode"}>{isDark ? "☀" : "☾"}</button>
          {user ? (
            <>
              {pillText && <button className={`badge-btn ${b.effectiveTier}`} onClick={() => go("billing")}>{pillText}</button>}
              <button className="av" title={`${user.name} — Settings`} aria-label="Settings" onClick={() => go("settings")} style={{ border: 0, cursor: "pointer" }}>{user.name[0].toUpperCase()}</button>
              <button className="gh" onClick={logout}>Sign out</button>
            </>
          ) : (
            <button className="b" style={{ padding: "7px 16px" }} onClick={() => go("today", "in")}>Sign in</button>
          )}
        </div>
      </header>
      <main key={tab} className={tab === "home" ? "" : "enter"}>
        {bootErr && <div className="card row" role="alert" style={{ justifyContent: "space-between", marginBottom: 16 }}><span className="late">{bootErr}</span><button className="gh" onClick={loadMe}>Retry</button></div>}
        {head && <div className="ph"><h1>{head[0]}</h1><p>{head[1]}</p></div>}
        {tab === "home" && <Home go={go} />}
        {tab === "auth" && <Auth mode={mode} setMode={setMode} onAuth={signedIn} />}
        {tab === "privacy" && <Legal kind="privacy" onBack={() => go(user ? "today" : "home")} />}
        {tab === "terms" && <Legal kind="terms" onBack={() => go(user ? "today" : "home")} />}
        {user && tab === "today" && <Today user={user} go={go} />}
        {user && tab === "mat" && <Materials />}
        {user && tab === "ask" && <Ask billing={b} onBillingChange={setBilling} go={go} />}
        {user && tab === "cards" && <Flashcards />}
        {user && tab === "quiz" && <Quiz go={go} />}
        {user && tab === "cal" && <Calendar />}
        {user && tab === "billing" && <Billing onBillingChange={setBilling} />}
        {user && tab === "settings" && <Settings user={user} billing={b} onUserUpdate={(u) => { setUser(u); if (u.billing) setBilling(u.billing); }} onLogout={logout} go={go} />}
      </main>
      <footer className="foot">
        <span>© {new Date().getFullYear()} Pacely</span>
        <div className="row" style={{ gap: 14 }}>
          {user && <button onClick={() => go("billing")}>Pricing ($4/mo)</button>}
          {user && <button onClick={() => go("settings")}>Settings</button>}
          <button onClick={() => go("privacy")}>Privacy</button>
          <button onClick={() => go("terms")}>Terms</button>
        </div>
      </footer>
    </>
  );
}
