import { useEffect, useRef, useState } from "react";
import { api } from "../api";

const BUILD_GOOGLE_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID || "";

const GoogleIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
    <path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"/>
    <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"/>
    <path fill="#FBBC05" d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"/>
    <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"/>
  </svg>
);

export default function Auth({ mode, setMode, onAuth }) {
  const up = mode === "up";
  const [f, setF] = useState({ name: "", email: "", password: "" });
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [googleId, setGoogleId] = useState(BUILD_GOOGLE_ID);
  const [googleReady, setGoogleReady] = useState(false);
  const gref = useRef(null);
  const onAuthRef = useRef(onAuth);
  onAuthRef.current = onAuth;
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  // Fetch runtime GOOGLE_CLIENT_ID from the API so Docker/Render work without rebuilding the client.
  useEffect(() => {
    let active = true;
    api.authConfig()
      .then((cfg) => { if (active && cfg?.googleClientId) setGoogleId(cfg.googleClientId); })
      .catch(() => {});
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!googleId) return;
    const init = () => {
      if (!window.google?.accounts?.id || !gref.current) return;
      gref.current.innerHTML = "";
      window.google.accounts.id.initialize({
        client_id: googleId,
        callback: async ({ credential }) => {
          setErr("");
          setBusy(true);
          try { onAuthRef.current(await api.google(credential)); }
          catch (e) { setErr(e.message); }
          finally { setBusy(false); }
        },
      });
      window.google.accounts.id.renderButton(gref.current, {
        theme: "outline",
        size: "large",
        shape: "pill",
        text: "continue_with",
        width: 320,
      });
      setGoogleReady(true);
    };
    if (window.google?.accounts?.id) {
      init();
      return;
    }
    const existing = document.querySelector('script[src="https://accounts.google.com/gsi/client"]');
    if (existing) {
      existing.addEventListener("load", init);
      return () => existing.removeEventListener("load", init);
    }
    const s = document.createElement("script");
    s.src = "https://accounts.google.com/gsi/client";
    s.async = true;
    s.onload = init;
    s.onerror = () => setErr("Could not load Google sign-in. Please check your connection or blocker.");
    document.head.appendChild(s);
  }, [googleId, mode]);

  async function submit() {
    if (busy) return;
    setErr("");
    if (up && !f.name.trim()) return setErr("Enter your name.");
    if (!/^\S+@\S+\.\S+$/.test(f.email)) return setErr("Enter a valid email address.");
    if (f.password.length < 8) return setErr("Use at least 8 characters for the password.");
    setBusy(true);
    try { onAuth(up ? await api.register(f.name, f.email, f.password) : await api.login(f.email, f.password)); }
    catch (e) { setErr(e.message); }
    setBusy(false);
  }

  return (
    <div className="auth"><div className="card authc">
      <div className="tabs">
        <button className={up ? "" : "on"} onClick={() => { setMode("in"); setErr(""); }}>Sign in</button>
        <button className={up ? "on" : ""} onClick={() => { setMode("up"); setErr(""); }}>Create account</button>
      </div>
      <h1>{up ? "Create your account" : "Welcome back"}</h1>
      <p className="mut">{up ? "Start with a 15-day free AI trial. No card needed." : "Sign in to pick up where you left off."}</p>
      {up && <label>Name<input placeholder="Your name" value={f.name} onChange={set("name")} autoComplete="name" /></label>}
      <label>Email<input type="email" placeholder="you@college.edu" value={f.email} onChange={set("email")} autoComplete="email" /></label>
      <label>Password<input type="password" placeholder={up ? "At least 8 characters" : "Enter your password"} value={f.password} onChange={set("password")} autoComplete={up ? "new-password" : "current-password"} onKeyDown={(e) => { if (e.key === "Enter" && !e.nativeEvent.isComposing) submit(); }} /></label>
      <div id="aerr" role="alert">{err}</div>
      <button className="b" style={{ width: "100%" }} disabled={busy} onClick={submit}>{busy ? "Please wait…" : up ? "Create account" : "Sign in"}</button>
      <div className="or">or</div>
      {googleId ? (
        <>
          {!googleReady && <div className="mut ctr" style={{ marginBottom: 8 }}>Loading Google sign-in…</div>}
          <div id="gbtn" ref={gref} aria-label="Continue with Google" />
        </>
      ) : (
        <button
          type="button"
          className="g-fallback"
          onClick={() => setErr("Google sign-in is ready, but GOOGLE_CLIENT_ID is not set on this server yet. Add it to your .env (or Render env vars) and add this site URL under Authorized JavaScript origins in Google Cloud Console.")}
        >
          <GoogleIcon />
          <span>Continue with Google</span>
        </button>
      )}
    </div></div>
  );
}
