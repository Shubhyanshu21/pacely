// Minimal, safe markdown for chat answers (bold, italic, `code`, lists, headings, code blocks).
// Builds React elements only (no dangerouslySetInnerHTML), so model output can never inject HTML.
const INLINE = /(\*\*[^*\n]+\*\*|`[^`\n]+`|\*[^*\s][^*\n]*\*)/g;

function inline(text, k) {
  const out = [];
  let last = 0, i = 0, m;
  INLINE.lastIndex = 0;
  while ((m = INLINE.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const tok = m[0];
    if (tok.startsWith("**")) out.push(<strong key={`${k}-${i++}`}>{tok.slice(2, -2)}</strong>);
    else if (tok.startsWith("`")) out.push(<code key={`${k}-${i++}`} style={{ background: "rgba(127,127,127,.18)", padding: "1px 4px", borderRadius: 4 }}>{tok.slice(1, -1)}</code>);
    else out.push(<em key={`${k}-${i++}`}>{tok.slice(1, -1)}</em>);
    last = m.index + tok.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

export default function Md({ text }) {
  const lines = String(text || "").split("\n");
  const blocks = [];
  let para = [], list = null, code = null;
  const flushPara = () => { if (para.length) { blocks.push({ t: "p", lines: para }); para = []; } };
  const flushList = () => { if (list) { blocks.push(list); list = null; } };
  for (const line of lines) {
    if (/^\s*```/.test(line)) {
      if (code) { blocks.push({ t: "code", text: code.join("\n") }); code = null; } else { flushPara(); flushList(); code = []; }
      continue;
    }
    if (code) { code.push(line); continue; }
    const li = /^\s*(?:([-*\u2022])|(\d+)[.)])\s+(.*)$/.exec(line);
    if (li) { flushPara(); const ordered = !li[1]; if (!list || list.ordered !== ordered) { flushList(); list = { t: "list", ordered, items: [] }; } list.items.push(li[3]); continue; }
    flushList();
    const h = /^#{1,6}\s+(.*)$/.exec(line);
    if (h) { flushPara(); blocks.push({ t: "h", text: h[1] }); continue; }
    if (!line.trim()) { flushPara(); continue; }
    para.push(line);
  }
  if (code) blocks.push({ t: "code", text: code.join("\n") });
  flushPara(); flushList();
  return (
    <div>
      {blocks.map((b, i) =>
        b.t === "h" ? <div key={i} style={{ fontWeight: 700, margin: "6px 0 2px" }}>{inline(b.text, i)}</div>
        : b.t === "code" ? <pre key={i} style={{ background: "rgba(127,127,127,.15)", padding: 8, borderRadius: 6, overflowX: "auto", margin: "6px 0" }}><code>{b.text}</code></pre>
        : b.t === "list" ? (b.ordered
            ? <ol key={i} style={{ margin: "4px 0", paddingLeft: 22 }}>{b.items.map((x, j) => <li key={j}>{inline(x, `${i}.${j}`)}</li>)}</ol>
            : <ul key={i} style={{ margin: "4px 0", paddingLeft: 22 }}>{b.items.map((x, j) => <li key={j}>{inline(x, `${i}.${j}`)}</li>)}</ul>)
        : <p key={i} style={{ margin: "4px 0" }}>{b.lines.map((l, j) => <span key={j}>{j > 0 && <br />}{inline(l, `${i}.${j}`)}</span>)}</p>
      )}
    </div>
  );
}
