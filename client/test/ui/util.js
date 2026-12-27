const p2 = (n) => String(n).padStart(2, "0");
const toStr = (d) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
export const today = () => toStr(new Date());
export const addDays = (s, n) => { const [y, m, d] = s.split("-").map(Number); return toStr(new Date(y, m - 1, d + n)); };
export const fd = (s) => s;
export const p2x = p2;
