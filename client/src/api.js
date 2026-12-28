const BASE = import.meta.env.VITE_API_URL || "/api";
const CHAT_KEY = "pacely_chat";
let token = localStorage.getItem("pacely_token");
export const hasToken = () => !!token;

// Forget everything that belongs to the signed-in user on this browser (token and saved chat).
function clearSession() {
  token = null;
  try { localStorage.removeItem("pacely_token"); localStorage.removeItem(CHAT_KEY); } catch { /* storage unavailable */ }
}

async function call(path, { method = "GET", body, form, timeoutMs } = {}) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs || (form ? 180000 : 60000));
  const reqToken = token;
  let res;
  try {
    res = await fetch(BASE + path, {
      method,
      signal: ctrl.signal,
      headers: { ...(reqToken && { Authorization: `Bearer ${reqToken}` }), ...(body && { "Content-Type": "application/json" }) },
      body: form || (body && JSON.stringify(body)),
    });
  } catch (e) {
    throw new Error(e.name === "AbortError" ? "That took too long. Please try again." : "Can't reach the server. Check your connection and try again.");
  } finally {
    clearTimeout(timer);
  }
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && reqToken && reqToken === token && !path.startsWith("/auth/login")) {
    clearSession();
    window.dispatchEvent(new Event("pacely:logout"));
  }
  if (!res.ok) {
    const fallback = res.status === 413
      ? "This file is too large for the server to accept directly. Try a smaller file or compress the PDF."
      : `Request failed (${res.status})`;
    const err = new Error(data.error || fallback);
    err.status = res.status;
    err.code = data.code;
    err.billing = data.billing;
    throw err;
  }
  return data;
}

// SSE streaming helper for /ai/ask/stream with graceful error metadata.
async function askStream(question, subject, mode, history, onDelta) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 90000);
  const reqToken = token;
  try {
    const res = await fetch(`${BASE}/ai/ask/stream`, {
      method: "POST",
      signal: ctrl.signal,
      headers: {
        ...(reqToken && { Authorization: `Bearer ${reqToken}` }),
        "Content-Type": "application/json",
        Accept: "text/event-stream",
      },
      body: JSON.stringify({ question, subject, mode, history }),
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      if (res.status === 401 && reqToken && reqToken === token) {
        clearSession();
        window.dispatchEvent(new Event("pacely:logout"));
      }
      const err = new Error(data.error || `Request failed (${res.status})`);
      err.status = res.status;
      err.code = data.code;
      err.billing = data.billing;
      throw err;
    }
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buf = "", final = null;
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += decoder.decode(value, { stream: true });
      const blocks = buf.split("\n\n");
      buf = blocks.pop() || "";
      for (const blk of blocks) {
        let ev = "message", data = "";
        for (const line of blk.split("\n")) {
          if (line.startsWith("event:")) ev = line.slice(6).trim();
          else if (line.startsWith("data:")) data += line.slice(5).trim();
        }
        if (!data) continue;
        const parsed = JSON.parse(data);
        if (ev === "delta" && onDelta) onDelta(parsed.text || "");
        else if (ev === "done") final = parsed;
      }
    }
    return final || { answer: "", from: "none", sources: [] };
  } catch (e) {
    if (e.status) throw e;
    throw new Error(e.name === "AbortError" ? "That took too long. Please try again." : "Can't reach the server. Check your connection and try again.");
  } finally {
    clearTimeout(timer);
  }
}

const saveSession = (d) => {
  token = d.token;
  try { localStorage.setItem("pacely_token", token); } catch { /* storage unavailable */ }
  return d.user;
};
// Skips undefined/null values so we never send "today=undefined".
const q = (o) => new URLSearchParams(Object.entries(o).filter(([, v]) => v !== undefined && v !== null)).toString();

export const api = {
  register: async (name, email, password) => saveSession(await call("/auth/register", { method: "POST", body: { name, email, password } })),
  login: async (email, password) => saveSession(await call("/auth/login", { method: "POST", body: { email, password } })),
  authConfig: () => call("/auth/config"),
  google: async (credential) => saveSession(await call("/auth/google", { method: "POST", body: { credential } })),
  logout: clearSession,
  me: () => call("/auth/me"),
  updateMe: (body) => call("/auth/me", { method: "PATCH", body }),
  changePassword: (currentPassword, newPassword) => call("/auth/password", { method: "POST", body: { currentPassword, newPassword } }),
  deleteMe: () => call("/auth/me", { method: "DELETE" }),
  // Billing
  billingStatus: () => call("/billing/status"),
  startCheckout: () => call("/billing/checkout", { method: "POST" }),
  activateDemoPro: () => call("/billing/activate-demo", { method: "POST" }),
  cancelSubscription: (immediate = false) => call("/billing/cancel", { method: "POST", body: { immediate } }),
  // Subjects & Documents
  subjects: () => call("/subjects"),
  addSubject: (name, color) => call("/subjects", { method: "POST", body: { name, color } }),
  updateSubject: (id, body) => call(`/subjects/${id}`, { method: "PATCH", body }),
  deleteSubject: (id) => call(`/subjects/${id}`, { method: "DELETE" }),
  documents: () => call("/documents"),
  getDoc: (id) => call(`/documents/${id}`),
  uploadFile(subject, file) { const f = new FormData(); f.append("subject", subject); f.append("file", file); return call("/documents/upload", { method: "POST", form: f }); },
  addText: (subject, name, text) => call("/documents/text", { method: "POST", body: { subject, name, text } }),
  addPages: (subject, name, kind, size, pages) => call("/documents/pages", { method: "POST", body: { subject, name, kind, size, pages } }),
  appendPages: (id, pages) => call(`/documents/${id}/pages`, { method: "POST", body: { pages } }),
  docSummary: (id) => call(`/documents/${id}/summary`),
  deleteDoc: (id) => call(`/documents/${id}`, { method: "DELETE" }),
  // AI
  ask: (question, subject, mode, history) => call("/ai/ask", { method: "POST", body: { question, subject, mode, history } }),
  askStream,
  proposePlan: (subject, days, time, startDate, extra = {}) =>
    call("/ai/plan", { method: "POST", body: { subject, days, time, startDate, tzOffset: new Date().getTimezoneOffset(), ...extra } }),
  // Calendar
  events: (from, to) => call(`/events?${q({ from, to })}`),
  addEvent: (e) => call("/events", { method: "POST", body: e }),
  addEvents: (events) => call("/events/bulk", { method: "POST", body: { events } }),
  updateEvent: (id, body) => call(`/events/${id}`, { method: "PATCH", body }),
  deleteEvent: (id) => call(`/events/${id}`, { method: "DELETE" }),
  async exportIcs() {
    const res = await fetch(`${BASE}/events/export.ics`, { headers: { ...(token && { Authorization: `Bearer ${token}` }) } });
    if (!res.ok) throw new Error("Could not export calendar.");
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = "pacely-study-plan.ics"; a.click();
    URL.revokeObjectURL(url);
  },
  // Sessions & Stats
  logSession: (subject, seconds, date) => call("/sessions", { method: "POST", body: { subject, seconds, date } }),
  stats: (today) => call(`/stats?${q({ today })}`),
  // Quizzes
  newQuiz: (subject, count = 5) => call("/quizzes/generate", { method: "POST", body: { subject, count } }),
  saveQuiz: (subject, score, total, weak) => call("/quizzes", { method: "POST", body: { subject, score, total, weak } }),
  quizSummary: () => call("/quizzes/summary"),
  // Flashcards (SM-2)
  flashcards: (subject, due, today) => call(`/flashcards?${q({ subject, due: due ? "1" : undefined, today })}`),
  dueFlashcards: (today) => call(`/flashcards/due?${q({ today })}`),
  addFlashcard: (subject, front, back, topic, dueDate) => call("/flashcards", { method: "POST", body: { subject, front, back, topic, dueDate } }),
  generateFlashcards: (subject, count, today) => call("/flashcards/generate", { method: "POST", body: { subject, count, today } }),
  reviewFlashcard: (id, rating, today) => call(`/flashcards/${id}/review`, { method: "POST", body: { rating, today } }),
  deleteFlashcard: (id) => call(`/flashcards/${id}`, { method: "DELETE" }),
};
