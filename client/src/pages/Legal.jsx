export default function Legal({ kind, onBack }) {
  const privacy = kind === "privacy";
  return (
    <div className="card" style={{ maxWidth: 780, margin: "0 auto" }}>
      <div className="row" style={{ justifyContent: "space-between", marginBottom: 12 }}>
        <h1 style={{ margin: 0, fontSize: 28 }}>{privacy ? "Privacy Policy" : "Terms of Service"}</h1>
        <button className="gh" onClick={onBack}>Back</button>
      </div>
      <p className="mut">Last updated: December 2026</p>
      {privacy ? (
        <>
          <h3>What we store</h3>
          <p>Pacely stores your account details (name, email, hashed password or Google account ID), study subjects, uploaded notes, flashcards, quiz scores, study sessions, and calendar events strictly to provide the app.</p>
          <h3>AI processing</h3>
          <p>When you ask a question, the relevant passages from your notes are sent to the configured AI provider (Gemini or Anthropic) solely to generate your answer. We never sell your notes or personal data.</p>
          <h3>Billing &amp; cookies</h3>
          <p>Subscriptions are processed securely through Stripe when enabled. Pacely never stores raw card numbers. Your browser stores your session token and theme preference locally.</p>
          <h3>Deleting your data</h3>
          <p>You can permanently delete your account and all associated data anytime from <b>Settings → Delete account</b>.</p>
        </>
      ) : (
        <>
          <h3>Free trial &amp; subscription</h3>
          <p>Every new account starts with a <b>15-day free trial</b> of Pacely AI (up to 25 questions/day, 10/min). After the trial ends, AI answers require a <b>\$4/month</b> Pacely Pro subscription (up to 300 questions/day, 30/min). Notes, flashcards, quizzes, timer, and calendar remain free.</p>
          <h3>Acceptable use</h3>
          <p>Only upload study material you have the right to use. Automated scraping, abusing AI rate limits, or attempting to bypass trial/subscription checks may result in account suspension.</p>
          <h3>No warranty</h3>
          <p>AI-generated answers assist studying and may occasionally contain errors—always verify important exam material against your official course notes.</p>
        </>
      )}
    </div>
  );
}
