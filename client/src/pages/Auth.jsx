import { useEffect, useRef, useState } from "react";
import { api } from "../api";

const GOOGLE_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID;

export default function Auth({ mode, setMode, onAuth }) {
  const up = mode === "up";
  const [f, setF] = useState({ name: "", email: "", password: "" });
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const gref = useRef(null);
  const onAuthRef = useRef(onAuth);
  onAuthRef.current = onAuth;
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  useEffect(() => {
    if (!GOOGLE_ID) return;
    const init = () => {
      if (!window.google?.accounts?.id) return;
      window.google.accounts.id.initialize({ client_id: GOOGLE_ID, callback: async ({ credential }) => { try { onAuthRef.current(await api.google(credential)); } catch (e) { setErr(e.message); } } });
      if (gref.current) window.google.accounts.id.renderButton(gref.current, { theme: "outline", size: "large", shape: "pill", text: "continue_with", width: 320 });
    };
    if (window.google?.accounts) init();
    else {
      const s = document.createElement("script");
      s.src = "https://accounts.google.com/gsi/client";
      s.async = true;
      s.onload = init;
      s.onerror = () => setErr("Could not load Google sign-in.");
      document.head.appendChild(s);
    }
  }, []);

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
      <p className="mut">{up ? "Your notes, plans and streak stay with your account." : "Sign in to pick up where you left off."}</p>
      {up && <label>Name<input placeholder="Your name" value={f.name} onChange={set("name")} autoComplete="name" /></label>}
      <label>Email<input type="email" placeholder="you@college.edu" value={f.email} onChange={set("email")} autoComplete="email" /></label>
      <label>Password<input type="password" placeholder={up ? "At least 8 characters" : "Enter your password"} value={f.password} onChange={set("password")} autoComplete={up ? "new-password" : "current-password"} onKeyDown={(e) => { if (e.key === "Enter" && !e.nativeEvent.isComposing) submit(); }} /></label>
      <div id="aerr" role="alert">{err}</div>
      <button className="b" style={{ width: "100%" }} disabled={busy} onClick={submit}>{busy ? "Please wait…" : up ? "Create account" : "Sign in"}</button>
      {GOOGLE_ID && <><div className="or">or</div><div id="gbtn" ref={gref} /></>}
    </div></div>
  );
}
