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

// URL <-> tab mapping so browser Back / Forward and page refreshes stay inside Pacely.
const PATH_BY_TAB = {
  home: "/",
  today: "/today",
  mat: "/materials",
  ask: "/ask",
  cards: "/flashcards",
  quiz: "/quiz",
  cal: "/calendar",
  billing: "/billing",
  settings: "/settings",
  privacy: "/privacy",
  terms: "/terms",
};
const TAB_BY_PATH = Object.fromEntries(Object.entries(PATH_BY_TAB).map(([k, v]) => [v, k]));

function readRoute(pathname = window.location.pathname) {
  const p = pathname.length > 1 && pathname.endsWith("/") ? pathname.slice(0, -1) : pathname;
  if (p === "/login" || p === "/signin") return { tab: "auth", mode: "in" };
  if (p === "/signup" || p === "/register") return { tab: "auth", mode: "up" };
  return { tab: TAB_BY_PATH[p] || "home", mode: null };
}

function pathFor(tab, mode) {
  if (tab === "auth") return mode === "up" ? "/signup" : "/login";
  return PATH_BY_TAB[tab] || "/";
}

export default function App() {
  const initial = readRoute();
  const [user, setUser] = useState(null);
  const [billing, setBilling] = useState(null);
  const [tab, setTab] = useState(initial.tab);
  const [mode, setMode] = useState(initial.mode || "in");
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

  const navigate = (targetTab, targetMode, { replace = false } = {}) => {
    const nextMode = targetMode || mode;
    if (targetMode) setMode(targetMode);
    setTab(targetTab);
    const nextPath = pathFor(targetTab, nextMode);
    if (window.location.pathname !== nextPath) {
      window.history[replace ? "replaceState" : "pushState"]({ tab: targetTab, mode: nextMode }, "", nextPath);
    }
    window.scrollTo(0, 0);
  };

  const loadMe = () => {
    setBootErr("");
    setBooting(true);
    api.me()
      .then((d) => {
        setUser(d.user);
        setBilling(d.user.billing || null);
        const params = new URLSearchParams(window.location.search);
        const r = readRoute();
        if (params.get("billing")) {
          navigate("billing", null, { replace: true });
        } else if (r.tab === "auth" || r.tab === "home") {
          navigate("today", null, { replace: true });
        } else {
          setTab(r.tab);
        }
      })
      .catch((e) => {
        if (e.status !== 401) setBootErr(e.message || "Can't reach the server.");
        else {
          const r = readRoute();
          if (!PUBLIC_TABS.has(r.tab)) navigate("auth", "in", { replace: true });
        }
      })
      .finally(() => setBooting(false));
  };

  useEffect(() => {
    if (hasToken()) {
      loadMe();
    } else {
      const r = readRoute();
      if (!PUBLIC_TABS.has(r.tab)) navigate("auth", "in", { replace: true });
      else window.history.replaceState({ tab: r.tab, mode: r.mode || "in" }, "", window.location.pathname + window.location.search);
    }

    const onPop = () => {
      const r = readRoute();
      if (r.mode) setMode(r.mode);
      if (!PUBLIC_TABS.has(r.tab) && !hasToken()) {
        setTab("auth");
        setMode("in");
      } else {
        setTab(r.tab);
      }
      window.scrollTo(0, 0);
    };
    const out = () => {
      setUser(null);
      setBilling(null);
      setBootErr("");
      navigate("home", null, { replace: true });
    };
    window.addEventListener("popstate", onPop);
    window.addEventListener("pacely:logout", out);
    return () => {
      window.removeEventListener("popstate", onPop);
      window.removeEventListener("pacely:logout", out);
    };
  }, []);

  const go = (t, m) => {
    const nextMode = m || mode;
    if (!PUBLIC_TABS.has(t) && !user) {
      navigate("auth", nextMode);
      return;
    }
    navigate(t, m);
  };
  const changeAuthMode = (m) => {
    navigate("auth", m, { replace: true });
  };
  const signedIn = (u) => {
    setUser(u);
    setBilling(u.billing || null);
    navigate("today", null, { replace: false });
  };
  const logout = () => {
    api.logout();
    setUser(null);
    setBilling(null);
    navigate("home");
  };
  const backFromLegal = () => {
    if (window.history.length > 1) window.history.back();
    else go(user ? "today" : "home");
  };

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
        {tab === "auth" && <Auth mode={mode} setMode={changeAuthMode} onAuth={signedIn} />}
        {tab === "privacy" && <Legal kind="privacy" onBack={backFromLegal} />}
        {tab === "terms" && <Legal kind="terms" onBack={backFromLegal} />}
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
