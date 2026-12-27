export default function Legal({ kind, onBack }) {
  const privacy = kind === "privacy";

  const privacyToc = [
    ["overview", "1. Overview"],
    ["collect", "2. Information we collect"],
    ["use", "3. How we use your information"],
    ["ai", "4. AI processing & third-party services"],
    ["storage", "5. Storage, cookies & security"],
    ["rights", "6. Your rights & deletion"],
    ["retention", "7. Retention & children’s privacy"],
    ["contact", "8. Contact us"],
  ];

  const termsToc = [
    ["account", "1. Accounts & eligibility"],
    ["trial", "2. Free trial, pricing & billing"],
    ["refunds", "3. Cancellation & refunds"],
    ["content", "4. Your notes & intellectual property"],
    ["acceptable", "5. Acceptable use & fair-use limits"],
    ["ai-disclaimer", "6. AI-generated responses"],
    ["termination", "7. Suspension & termination"],
    ["liability", "8. Disclaimers & liability"],
    ["law", "9. Changes & governing law"],
    ["contact-terms", "10. Contact"],
  ];

  const toc = privacy ? privacyToc : termsToc;

  return (
    <article className="card legal">
      <div className="row" style={{ justifyContent: "space-between", alignItems: "flex-start", gap: 16 }}>
        <div>
          <span className="badge trial" style={{ marginBottom: 10 }}>{privacy ? "Privacy" : "Legal"}</span>
          <h1 style={{ margin: "4px 0 6px", fontSize: "clamp(28px,4vw,38px)", letterSpacing: "-.03em" }}>
            {privacy ? "Privacy Policy" : "Terms of Service"}
          </h1>
          <p className="mut" style={{ margin: 0 }}>
            Effective date: 28 December 2026 · Applies to Pacely web app and API
          </p>
        </div>
        <button className="gh" onClick={onBack}>← Back</button>
      </div>

      <p className="legal-lead">
        {privacy
          ? "Pacely is built for students who want help studying from their own notes without giving up their privacy. This policy explains, in plain English, what data we store, which services process it, and how you can remove it whenever you like."
          : "By creating a Pacely account or using the website, you agree to these terms. We kept them readable and free of unnecessary legal jargon so you know exactly how your notes, free trial, and subscription work."}
      </p>

      <nav className="legal-toc" aria-label="On this page">
        <b>Contents</b>
        <div>
          {toc.map(([id, label]) => (
            <a key={id} href={`#${id}`}>{label}</a>
          ))}
        </div>
      </nav>

      {privacy ? (
        <div className="legal-body">
          <section id="overview">
            <h2>1. Overview</h2>
            <p>Pacely is operated as an independent study-software service (“Pacely”, “we”, “us”). We collect only what is needed to run your study workspace: storing your notes, answering questions from them, generating quizzes and flashcards, tracking focus sessions, and managing optional paid access.</p>
            <p>We do <strong>not</strong> sell your personal information, serve third-party ads, or share your study material with advertisers or data brokers.</p>
          </section>

          <section id="collect">
            <h2>2. Information we collect</h2>
            <ul>
              <li><strong>Account information:</strong> your name, email address, course/semester (if you add them), daily study goal, and either a salted bcrypt hash of your password or your verified Google account identifier if you use “Continue with Google”. We never see or store your Google password.</li>
              <li><strong>Study content you provide:</strong> subjects, pasted notes, uploaded PDF/TXT/MD files (extracted into searchable text passages), custom flashcards, quiz attempts, weak-topic history, calendar events, exams, and focus-timer durations.</li>
              <li><strong>Usage &amp; billing metadata:</strong> your active plan status (<code>trial</code>, <code>free</code>, or <code>pro</code>), trial and renewal dates, daily AI question count (for rate limiting), and Stripe customer/subscription IDs when you subscribe. Raw card numbers are never sent to or stored on Pacely’s servers.</li>
              <li><strong>Technical logs:</strong> basic request metadata such as IP address (used temporarily for rate limiting and abuse prevention) and server error logs.</li>
            </ul>
          </section>

          <section id="use">
            <h2>3. How we use your information</h2>
            <ul>
              <li>To authenticate you securely and keep your study workspace separated from other users.</li>
              <li>To parse and index your notes so searches, topic summaries, quizzes, and flashcards work across your subjects.</li>
              <li>To enforce the 15-day free trial, $4/month Pro access, and per-minute / daily fair-use limits.</li>
              <li>To process subscription checkouts, renewals, and cancellations, and to respond to support requests you send us.</li>
            </ul>
          </section>

          <section id="ai">
            <h2>4. AI processing &amp; third-party services</h2>
            <p>To keep Pacely reliable, we rely on a small set of well-known infrastructure providers:</p>
            <ul>
              <li><strong>MongoDB Atlas:</strong> stores your encrypted-in-transit account and study records.</li>
              <li><strong>Hosting provider (e.g. Render):</strong> serves the web app and API over HTTPS.</li>
              <li><strong>AI model providers (Google Gemini API or Anthropic Claude API):</strong> when you send a question in Ask Pacely, your question, recent Q&amp;A context, and the top matching passages from your notes are transmitted to the configured AI provider solely to generate a reply. Uploaded documents are not sent in full unless matched as relevant passages.</li>
              <li><strong>Google Identity Services (optional):</strong> only loaded when you sign in using “Continue with Google”.</li>
              <li><strong>Stripe (when paid billing is enabled):</strong> handles card payments, tax invoices, and subscription lifecycle webhooks.</li>
            </ul>
          </section>

          <section id="storage">
            <h2>5. Storage, cookies &amp; security</h2>
            <p>Pacely uses browser <code>localStorage</code> strictly for essential functionality: keeping you signed in (JWT session token), remembering your light/dark theme choice, and preserving your recent chat history on the current device. Clearing your site data or clicking <strong>Sign out</strong> wipes your token and saved chat immediately.</p>
            <p>All production traffic is served over HTTPS with security headers (Helmet + Content Security Policy), hashed passwords (bcrypt, cost 12), parameterized MongoDB queries, PDF header validation, and per-user rate limits. No online service can guarantee 100% security, so please avoid uploading highly sensitive government IDs, financial records, or confidential third-party documents.</p>
          </section>

          <section id="rights">
            <h2>6. Your rights &amp; deletion</h2>
            <p>Depending on where you live (including under India’s Digital Personal Data Protection Act, 2023 and the EU/UK GDPR), you may have the right to access, correct, export, or erase your personal data.</p>
            <ul>
              <li><strong>Access &amp; edit:</strong> update your profile, course, semester, daily goal, and password in <strong>Settings</strong>, and export your study calendar as an <code>.ics</code> file.</li>
              <li><strong>Delete individual items:</strong> remove any note, subject, flashcard, or calendar event directly inside the app.</li>
              <li><strong>Full account deletion:</strong> use <strong>Settings → Delete account</strong> to permanently erase your user record and every linked subject, document, passage, flashcard, quiz, study session, and event from our database.</li>
            </ul>
          </section>

          <section id="retention">
            <h2>7. Retention &amp; children’s privacy</h2>
            <p>We keep your data for as long as your account remains active. Once you delete your account, your records are removed immediately from the live database; standard encrypted provider backups may persist briefly before rotating out automatically.</p>
            <p>Pacely is intended for high school, college, and adult learners aged <strong>13 and older</strong>. If you believe a child under 13 created an account without appropriate consent, contact us and we will remove it promptly.</p>
          </section>

          <section id="contact">
            <h2>8. Contact us</h2>
            <p>Questions about privacy or data requests? Email <a href="mailto:support@pacely.app">support@pacely.app</a> and we will respond as soon as reasonably possible (typically within 5 business days). If we make material updates to this policy, we will update the effective date at the top of this page.</p>
          </section>
        </div>
      ) : (
        <div className="legal-body">
          <section id="account">
            <h2>1. Accounts &amp; eligibility</h2>
            <p>You must be at least 13 years old (or the minimum age required to consent to online services in your country) to use Pacely. You are responsible for keeping your password confidential and for activity occurring under your account. Please provide an accurate email address so we can help you recover access or verify billing issues.</p>
          </section>

          <section id="trial">
            <h2>2. Free trial, pricing &amp; billing</h2>
            <p>Every new account automatically receives a <strong>15-day free trial</strong> of Pacely AI with no payment card required. During the trial, you may send up to <strong>25 AI questions per day</strong> (burst limit: 10 requests per minute).</p>
            <p>After your 15-day trial ends, non-AI tools—notes, PDF uploads, summaries, flashcards, auto-generated quizzes, focus timer, streak tracking, and calendar—remain accessible for free. Continued access to Ask Pacely AI requires a <strong>Pacely Pro subscription at $4 USD per month</strong> (plus any applicable local taxes charged by Stripe), which renews monthly until cancelled and raises your limit to <strong>300 AI questions per day</strong> (burst limit: 30 requests per minute).</p>
          </section>

          <section id="refunds">
            <h2>3. Cancellation &amp; refunds</h2>
            <p>You can cancel auto-renewal at any time from <strong>Plan &amp; Billing</strong>. Cancellation stops future charges and leaves Pro active through the end of the current 30-day cycle.</p>
            <p>Because API compute costs are incurred immediately as AI questions are answered, monthly payments are generally non-refundable once the cycle is used. However, if you were charged by mistake, hit a technical outage preventing you from using Pro, or request a refund within 7 days of an unintended renewal with minimal usage, email <a href="mailto:support@pacely.app">support@pacely.app</a> and we will review it fairly.</p>
          </section>

          <section id="content">
            <h2>4. Your notes &amp; intellectual property</h2>
            <p>You retain full ownership of the notes, PDFs, flashcards, and other material you upload to Pacely. You grant us a limited, revocable license to store, extract text from, index, and transmit relevant passages to our configured AI provider solely to operate the features you request.</p>
            <p>Pacely’s software, branding, interface design, and underlying code remain our property and may not be copied, resold, or redistributed without written permission.</p>
          </section>

          <section id="acceptable">
            <h2>5. Acceptable use &amp; fair-use limits</h2>
            <p>To keep Pacely fast and affordable for every student, you agree not to:</p>
            <ul>
              <li>Upload copyrighted textbooks you lack permission to use, unlawful content, malware, or files that violate another person’s privacy.</li>
              <li>Share one paid Pro account across multiple people or create automated accounts to bypass the 15-day trial limit.</li>
              <li>Scrape the API, stress-test rate limits, probe for vulnerabilities without written permission, or inject prompts intended to disrupt service.</li>
            </ul>
            <p>Daily and per-minute rate limits reset automatically (burst limits each minute; daily quotas at midnight UTC) and may be adjusted modestly to protect service stability.</p>
          </section>

          <section id="ai-disclaimer">
            <h2>6. AI-generated responses</h2>
            <p>Ask Pacely is designed to cite passages from your notes, and will tell you when something isn’t found. Even so, language models can occasionally summarize imperfectly, omit nuance, or make mistakes—especially in general-chat mode. Pacely is a study aid, <strong>not</strong> a substitute for your professor’s rubric, textbook, or official syllabus. Always double-check critical definitions, formulas, and exam dates before submitting coursework or sitting an exam.</p>
          </section>

          <section id="termination">
            <h2>7. Suspension &amp; termination</h2>
            <p>You may stop using Pacely and delete your account anytime from <strong>Settings</strong>. We may temporarily limit or terminate an account that seriously violates these terms, attempts to defraud billing, or jeopardizes the stability or security of the platform.</p>
          </section>

          <section id="liability">
            <h2>8. Disclaimers &amp; limitation of liability</h2>
            <p>Pacely is provided “as is” and “as available”. We work to keep the app reliable, but we cannot promise uninterrupted uptime, zero bugs, or specific exam grades. To the maximum extent allowed by law, Pacely is not liable for indirect or consequential losses (such as missed deadlines or academic outcomes), and our total aggregate liability for any claim related to the service is limited to the amount you paid Pacely in the 3 months preceding the claim (or $4 USD, if greater).</p>
          </section>

          <section id="law">
            <h2>9. Changes &amp; governing law</h2>
            <p>We may update these terms as Pacely adds features or adjusts pricing. If we make a significant change that affects your subscription or rights, we will post a clear notice in the app or email registered users before it takes effect. Continuing to use Pacely after an update means you accept the revised terms.</p>
            <p>These terms are governed by the laws of India, without prejudice to any mandatory consumer-protection laws that apply in your country of residence.</p>
          </section>

          <section id="contact-terms">
            <h2>10. Contact</h2>
            <p>For billing help, bug reports, or legal notices, reach out at <a href="mailto:support@pacely.app">support@pacely.app</a>.</p>
          </section>
        </div>
      )}
    </article>
  );
}
