export const p2 = (n) => String(n).padStart(2, "0");
export const iso = (d) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
export const today = () => iso(new Date());
export const addDays = (s, n) => { const d = new Date(s + "T00:00"); d.setDate(d.getDate() + n); return iso(d); };
export const fd = (s) => new Date(s + "T00:00").toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" });
export const COLORS = ["#2f5bea", "#d9822b", "#1f9d6b", "#b4448c", "#7a5af8"];
