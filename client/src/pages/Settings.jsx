import { useState } from "react";
import { api } from "../api";

export default function Settings({ user, billing, onUserUpdate, onLogout, go }) {
  const [f, setF] = useState({
    name: user.name || "",
    goalMinutes: user.goalMinutes || 120,
    course: user.course || "",
    semester: user.semester || "",
  });
  const [pw, setPw] = useState({ currentPassword: "", newPassword: "" });
  const [confirmDel, setConfirmDel] = useState("");
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  async function saveProfile() {
    setBusy(true); setErr(""); setMsg("");
    try {
      const d = await api.updateMe({
        name: f.name.trim(),
        goalMinutes: Math.min(1440, Math.max(10, Math.round(+f.goalMinutes) || 120)),
        course: f.course.trim(),
        semester: f.semester.trim(),
      });
      onUserUpdate(d.user);
      setMsg("Profile saved.");
    } catch (e) { setErr(e.message); }
    finally { setBusy(false); }
  }

  async function changePassword() {
    if (pw.newPassword.length < 8) return setErr("Use at least 8 characters for the new password.");
    setBusy(true); setErr(""); setMsg("");
    try {
      await api.changePassword(pw.currentPassword, pw.newPassword);
      setPw({ currentPassword: "", newPassword: "" });
      setMsg("Password updated.");
    } catch (e) { setErr(e.message); }
    finally { setBusy(false); }
  }

  async function deleteAccount() {
    if (confirmDel !== "DELETE") return setErr('Type "DELETE" to confirm account deletion.');
    setBusy(true); setErr("");
    try {
      await api.deleteMe();
      onLogout();
    } catch (e) { setErr(e.message); setBusy(false); }
  }

  const b = billing || user.billing;
  return (
    <div className="g">
      <div className="card">
        <h2>Profile</h2>
        <label className="field">Name<input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></label>
        <label className="field">Daily goal (minutes)<input type="number" min="10" max="1440" value={f.goalMinutes} onChange={(e) => setF({ ...f, goalMinutes: e.target.value })} /></label>
        <label className="field">Course<input placeholder="e.g. B.Tech CSE" value={f.course} onChange={(e) => setF({ ...f, course: e.target.value })} /></label>
        <label className="field">Semester<input placeholder="e.g. Sem 5" value={f.semester} onChange={(e) => setF({ ...f, semester: e.target.value })} /></label>
        <div className="row" style={{ marginTop: 14 }}>
          <button className="b" disabled={busy || !f.name.trim()} onClick={saveProfile}>Save profile</button>
        </div>
        {err && <p className="late" role="alert">{err}</p>}
        {msg && <p style={{ color: "var(--ok)" }}>{msg}</p>}
      </div>

      <div className="card">
        <h2>Plan &amp; Security</h2>
        {b && (
          <div className="tier-box" style={{ marginBottom: 18 }}>
            <div className="row" style={{ justifyContent: "space-between" }}>
              <div>
                <b>{b.effectiveTier === "pro" ? "Pacely Pro ($4/mo)" : b.effectiveTier === "trial" ? `Free Trial (${b.trialDaysLeft}d left)` : "Trial Expired"}</b>
                <div className="mut">{b.usage.usedToday} / {b.limits.daily} AI questions today</div>
              </div>
              <button className="gh" onClick={() => go("billing")}>Manage plan</button>
            </div>
          </div>
        )}
        <h3>Change password</h3>
        <label className="field">Current password<input type="password" placeholder="Leave blank if Google sign-in" value={pw.currentPassword} onChange={(e) => setPw({ ...pw, currentPassword: e.target.value })} /></label>
        <label className="field">New password<input type="password" placeholder="At least 8 characters" value={pw.newPassword} onChange={(e) => setPw({ ...pw, newPassword: e.target.value })} /></label>
        <button className="gh" style={{ marginTop: 12 }} disabled={busy || !pw.newPassword} onClick={changePassword}>Update password</button>

        <h3 style={{ color: "var(--bad)", marginTop: 26 }}>Danger zone</h3>
        <p className="mut">Deleting your account permanently removes all notes, flashcards, quizzes, sessions, and events.</p>
        <div className="row">
          <input placeholder='Type "DELETE" to confirm' value={confirmDel} onChange={(e) => setConfirmDel(e.target.value)} />
          <button className="clr" disabled={busy || confirmDel !== "DELETE"} onClick={deleteAccount}>Delete account</button>
        </div>
      </div>
    </div>
  );
}
