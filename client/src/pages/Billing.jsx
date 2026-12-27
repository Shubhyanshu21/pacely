import { useEffect, useState } from "react";
import { api } from "../api";

export default function Billing({ onBillingChange }) {
  const [st, setSt] = useState(null);
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  const load = async () => {
    try {
      const data = await api.billingStatus();
      setSt(data);
      onBillingChange?.(data);
    } catch (e) {
      setErr(e.message);
    }
  };
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("billing") === "success") {
      setMsg("Payment received! Your Pacely Pro subscription is active.");
      window.history.replaceState({}, "", window.location.pathname);
    } else if (params.get("billing") === "cancelled") {
      setErr("Checkout was cancelled. No charge was made.");
      window.history.replaceState({}, "", window.location.pathname);
    }
    load();
  }, []);

  async function upgrade() {
    if (busy) return;
    setBusy(true); setErr(""); setMsg("");
    try {
      if (st?.stripeConfigured) {
        const { url } = await api.startCheckout();
        if (url) window.location.href = url;
      } else if (st?.demoBillingEnabled) {
        const updated = await api.activateDemoPro();
        setSt((c) => ({ ...c, ...updated }));
        onBillingChange?.(updated);
        setMsg("Sandbox Pro activated for 30 days (test mode — no real charge).");
      } else {
        setErr("Subscriptions are not configured on this server yet.");
      }
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function cancel(immediate = false) {
    if (busy) return;
    setBusy(true); setErr(""); setMsg("");
    try {
      const updated = await api.cancelSubscription(immediate);
      setSt((c) => ({ ...c, ...updated }));
      onBillingChange?.(updated);
      setMsg(immediate ? "Pro plan ended. Your notes, quizzes, and calendar remain accessible." : "Auto-renewal cancelled. You keep Pro access until the end of your billing cycle.");
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  }

  if (!st) return <div className="card"><p className="mut">{err || "Loading plan details…"}</p></div>;

  const pct = st.limits.daily > 0 ? Math.min(100, Math.round((st.usage.usedToday / st.limits.daily) * 100)) : 0;
  const tierLabel = st.effectiveTier === "pro" ? "Pacely Pro" : st.effectiveTier === "trial" ? "15-Day Free Trial" : "Trial Expired (Free)";

  return (
    <div className="bento">
      <div className="card c7">
        <div className="row" style={{ justifyContent: "space-between", alignItems: "flex-start" }}>
          <div>
            <span className={`badge ${st.effectiveTier}`}>{tierLabel}</span>
            <h2 style={{ marginTop: 10, fontSize: 24 }}>
              {st.effectiveTier === "pro" && `${st.proDaysLeft} day${st.proDaysLeft === 1 ? "" : "s"} left in this month`}
              {st.effectiveTier === "trial" && `${st.trialDaysLeft} day${st.trialDaysLeft === 1 ? "" : "s"} left in your free trial`}
              {st.effectiveTier === "free" && "Upgrade to keep using AI answers"}
            </h2>
            <p className="mut" style={{ margin: "4px 0 0" }}>
              {st.effectiveTier === "pro" && (st.cancelAtPeriodEnd ? "Auto-renewal is off." : "Renews monthly at $4/month.")}
              {st.effectiveTier === "trial" && `Full AI access until ${new Date(st.trialEndsAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}. Then $4/month to continue AI.`}
              {st.effectiveTier === "free" && "Your notes, summaries, flashcards, quizzes, timer, and calendar stay free forever."}
            </p>
          </div>
          <div style={{ textAlign: "right" }}>
            <div className="price">${st.priceUsd}<span>/mo</span></div>
            <div className="mut">for AI access</div>
          </div>
        </div>

        <div style={{ marginTop: 20 }}>
          <div className="row" style={{ justifyContent: "space-between", marginBottom: 6 }}>
            <span className="mut">AI questions used today</span>
            <b>{st.usage.usedToday} / {st.limits.daily}</b>
          </div>
          <div className="meter"><i style={{ width: `${pct}%`, background: pct >= 90 ? "var(--bad)" : "var(--acc)" }} /></div>
          <p className="mut" style={{ margin: "8px 0 0" }}>
            Burst limit: <b>{st.limits.rpm} req/min</b> · Daily quota resets at midnight UTC.
          </p>
        </div>

        {err && <p className="late" role="alert" style={{ marginTop: 14 }}>{err}</p>}
        {msg && <p style={{ color: "var(--ok)", marginTop: 14 }}>{msg}</p>}

        <div className="row" style={{ marginTop: 20 }}>
          {st.effectiveTier !== "pro" && (
            <button className="b" disabled={busy} onClick={upgrade}>
              {busy ? "Please wait…" : st.stripeConfigured ? "Subscribe — $4/month" : st.demoBillingEnabled ? "Activate Pro (Sandbox $4/mo)" : "Subscribe — $4/month"}
            </button>
          )}
          {st.effectiveTier === "pro" && !st.cancelAtPeriodEnd && (
            <button className="gh" disabled={busy} onClick={() => cancel(false)}>Cancel renewal</button>
          )}
          {st.effectiveTier === "pro" && st.demoBillingEnabled && (
            <button className="clr" disabled={busy} onClick={() => cancel(true)}>End sandbox Pro now</button>
          )}
        </div>
        {!st.stripeConfigured && st.demoBillingEnabled && (
          <p className="mut" style={{ marginTop: 12, fontSize: 13 }}>
            Sandbox mode: Stripe keys aren’t configured yet, so activation grants 30 days of Pro for testing with no charge. Set <code>STRIPE_SECRET_KEY</code> and <code>STRIPE_WEBHOOK_SECRET</code> for live payments.
          </p>
        )}
      </div>

      <div className="card c5">
        <h2>Plan comparison</h2>
        <div className="tier-box">
          <h3>Free / After Trial <span className="mut">$0</span></h3>
          <ul className="mut clean-list">
            <li>Notes, PDFs, summaries &amp; search</li>
            <li>Flashcards, quizzes, timer &amp; calendar</li>
            <li>AI study planner (5 plans/min)</li>
            <li>AI Q&amp;A paused after day 15</li>
          </ul>
        </div>
        <div className="tier-box">
          <h3>15-Day Free Trial <span className="mut">$0</span></h3>
          <ul className="mut clean-list">
            <li>Everything in Free</li>
            <li><b>25 AI questions/day</b></li>
            <li><b>10 requests/min</b> burst limit</li>
            <li>No card required to start</li>
          </ul>
        </div>
        <div className="tier-box pro">
          <h3>Pacely Pro <span style={{ color: "var(--acc)" }}>$4/mo</span></h3>
          <ul className="clean-list">
            <li>Everything in Trial for 30 days</li>
            <li><b>300 AI questions/day</b></li>
            <li><b>30 requests/min</b> burst limit</li>
            <li>Priority AI streaming &amp; support</li>
          </ul>
        </div>
      </div>
    </div>
  );
}
