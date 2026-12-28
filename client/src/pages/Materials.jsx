import { useEffect, useState } from "react";
import { api } from "../api";
import { COLORS } from "../util";

const MAX_FILE_BYTES = 50 * 1024 * 1024;
const MAX_DIRECT_UPLOAD_BYTES = 3.5 * 1024 * 1024;
const MAX_BATCH_BYTES = 550 * 1024;
const MAX_ITEM_CHARS = 180000;

// Split oversized single-page or huge TXT/MD blocks cleanly on whitespace/newlines so every JSON batch stays small.
function splitLargeItems(items) {
  const out = [];
  for (const item of items) {
    if (!item.text || !item.text.trim()) continue;
    let rest = item.text;
    while (rest.length > MAX_ITEM_CHARS) {
      let cut = rest.lastIndexOf("\n", MAX_ITEM_CHARS);
      if (cut < MAX_ITEM_CHARS * 0.5) cut = rest.lastIndexOf(" ", MAX_ITEM_CHARS);
      if (cut < MAX_ITEM_CHARS * 0.5) cut = MAX_ITEM_CHARS;
      out.push({ page: item.page, text: rest.slice(0, cut) });
      rest = rest.slice(cut);
    }
    if (rest.trim()) out.push({ page: item.page, text: rest });
  }
  return out;
}

function makeBatches(items) {
  const batches = [];
  let cur = [], curBytes = 32;
  for (const item of splitLargeItems(items)) {
    const itemBytes = new Blob([JSON.stringify(item)]).size + 2;
    if (cur.length && curBytes + itemBytes > MAX_BATCH_BYTES) {
      batches.push(cur);
      cur = [];
      curBytes = 32;
    }
    cur.push(item);
    curBytes += itemBytes;
  }
  if (cur.length) batches.push(cur);
  return batches;
}

export default function Materials() {
  const [subs, setSubs] = useState([]);
  const [docs, setDocs] = useState([]);
  const [sum, setSum] = useState(null);
  const [preview, setPreview] = useState(null);
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState(null); // { id, name, color }
  const [err, setErr] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [ns, setNs] = useState("");
  const [sid, setSid] = useState("");
  const [name, setName] = useState("");
  const [text, setText] = useState("");

  const load = async () => {
    try {
      const [s, d] = await Promise.all([api.subjects(), api.documents()]);
      setSubs(s); setDocs(d);
      setSid((c) => (s.some((x) => x._id === c) ? c : s[0]?._id || ""));
    } catch (e) { setErr(e.message); }
  };
  useEffect(() => { load(); }, []);
  const act = async (fn) => { setBusy(true); setErr(""); setNote(""); try { await fn(); await load(); } catch (e) { setErr(e.message); } setNote(""); setBusy(false); };

  const uploadViaBrowser = async (f, ext) => {
    let items;
    if (ext === "pdf") {
      setNote("Reading PDF in your browser…");
      const { extractPdfPages } = await import("../pdfExtract");
      items = await extractPdfPages(f, (cur, total) => {
        setNote(`Extracting page ${cur} of ${total}…`);
      });
    } else if (ext === "txt" || ext === "md") {
      setNote("Reading text file…");
      const content = await f.text();
      items = [{ page: null, text: content }];
    } else {
      throw new Error("Only PDF, TXT and MD files are supported");
    }
    const batches = makeBatches(items);
    if (!batches.length) throw new Error("No readable text found in this file");
    let created = null;
    try {
      for (let i = 0; i < batches.length; i++) {
        setNote(batches.length > 1 ? `Saving part ${i + 1} of ${batches.length}…` : "Saving notes…");
        if (!created) created = await api.addPages(sid, f.name, ext, f.size, batches[i]);
        else created = await api.appendPages(created._id, batches[i]);
      }
    } catch (e) {
      if (created?._id) await api.deleteDoc(created._id).catch(() => {});
      throw e;
    }
  };

  const handleUpload = (f) => act(async () => {
    if (f.size > MAX_FILE_BYTES) {
      throw new Error("File is larger than 50 MB.");
    }
    const ext = (String(f.name || "").split(".").pop() || "").toLowerCase();
    if (f.size <= MAX_DIRECT_UPLOAD_BYTES) {
      try {
        await api.uploadFile(sid, f);
        return;
      } catch (e) {
        if (e.status !== 413 || !["pdf", "txt", "md"].includes(ext)) throw e;
      }
    }
    await uploadViaBrowser(f, ext);
  });

  const q = search.trim().toLowerCase();
  const visibleSubs = q
    ? subs.filter((s) => s.name.toLowerCase().includes(q) || docs.some((d) => d.subject === s._id && d.name.toLowerCase().includes(q)))
    : subs;

  return (
    <div className="g">
      <div className="card">
        <h2>Add material</h2>
        {subs.length === 0 ? <p className="mut">Create a subject first, then add notes to it.</p> : <>
          <div className="row"><select value={sid} onChange={(e) => setSid(e.target.value)}>{subs.map((s) => <option key={s._id} value={s._id}>{s.name}</option>)}</select><input style={{ flex: 1, minWidth: 160 }} placeholder="Title (optional)" value={name} onChange={(e) => setName(e.target.value)} /></div>
          <textarea placeholder="Paste notes. Start a line with # to mark a topic." value={text} onChange={(e) => setText(e.target.value)} />
          <div className="row"><button className="b" disabled={busy || !text.trim()} onClick={() => act(async () => { await api.addText(sid, name, text); setText(""); setName(""); })}>Save notes</button>
            <label className="mut row" style={{ minWidth: 0, maxWidth: "100%" }}><span>or upload PDF, TXT or MD (up to 50 MB)</span><input type="file" accept=".pdf,.txt,.md" disabled={busy} style={{ minWidth: 0, maxWidth: "100%", flex: "1 1 180px" }} onChange={(e) => { const f = e.target.files[0]; e.target.value = ""; f && handleUpload(f); }} /></label></div></>}
        {note && <p className="mut" role="status">{note}</p>}
        {err && <p className="late" role="alert">{err}</p>}
        <h3>New subject</h3>
        <div className="row"><input placeholder="Subject name" value={ns} onChange={(e) => setNs(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.nativeEvent.isComposing && ns.trim() && !busy) act(async () => { await api.addSubject(ns.trim(), COLORS[subs.length % COLORS.length]); setNs(""); }); }} /><button className="gh" disabled={busy || !ns.trim()} onClick={() => act(async () => { await api.addSubject(ns.trim(), COLORS[subs.length % COLORS.length]); setNs(""); })}>Add subject</button></div>
      </div>

      <div className="card">
        <div className="row" style={{ justifyContent: "space-between", marginBottom: 10 }}>
          <h2 style={{ margin: 0 }}>Your library</h2>
          {subs.length > 0 && <input style={{ maxWidth: 200, padding: "7px 12px" }} placeholder="Search notes…" value={search} onChange={(e) => setSearch(e.target.value)} />}
        </div>
        {subs.length === 0 ? <p className="mut">No subjects yet. Create one on the left to start adding notes.</p> : visibleSubs.map((s) => (
          <div key={s._id} style={{ marginBottom: 14 }}>
            {editing?.id === s._id ? (
              <div className="row" style={{ margin: "10px 0" }}>
                <input style={{ flex: 1, minWidth: 120 }} value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} />
                <input type="color" aria-label="Subject color" value={editing.color} onChange={(e) => setEditing({ ...editing, color: e.target.value })} style={{ width: 42, padding: 2, height: 38 }} />
                <button className="b" disabled={busy || !editing.name.trim()} onClick={() => act(async () => { await api.updateSubject(s._id, { name: editing.name.trim(), color: editing.color }); setEditing(null); })}>Save</button>
                <button className="gh" onClick={() => setEditing(null)}>Cancel</button>
              </div>
            ) : (
              <div className="row" style={{ justifyContent: "space-between", margin: "12px 0 6px" }}>
                <h3 style={{ margin: 0 }}><span className="dot" style={{ background: s.color }} /> {s.name}</h3>
                <div className="row" style={{ gap: 6 }}>
                  <button className="gh" style={{ padding: "4px 10px", fontSize: 12 }} onClick={() => setEditing({ id: s._id, name: s.name, color: s.color })}>Edit</button>
                  <button className="clr" style={{ padding: "4px 10px", fontSize: 12 }} disabled={busy} onClick={() => act(async () => { if (window.confirm(`Delete “${s.name}” and all its notes, quizzes, and flashcards?`)) await api.deleteSubject(s._id); })}>Delete</button>
                </div>
              </div>
            )}
            {docs.filter((d) => d.subject === s._id && (!q || d.name.toLowerCase().includes(q) || s.name.toLowerCase().includes(q))).map((d) => (
              <div key={d._id} className="task">
                <span>{d.name} <small className="mut">{d.chunkCount} passages</small></span>
                <button className="gh" onClick={() => act(async () => { setSum(null); setPreview(await api.getDoc(d._id)); })}>Preview</button>
                <button className="gh" onClick={() => act(async () => { setPreview(null); setSum(await api.docSummary(d._id)); })}>Summarize</button>
                <button className="gh" aria-label="Delete" onClick={() => act(async () => { await api.deleteDoc(d._id); setSum((c) => (c && c.document === d.name ? null : c)); setPreview((c) => (c && c._id === d._id ? null : c)); })}>✕</button>
              </div>
            ))}
            {!docs.some((d) => d.subject === s._id) && <p className="mut">No files yet.</p>}
          </div>
        ))}
        {sum && <div className="tier-box" style={{ marginTop: 12 }}><div className="row" style={{ justifyContent: "space-between" }}><b>Summary of {sum.document}</b><button className="gh" style={{ padding: "4px 10px", fontSize: 12 }} onClick={() => setSum(null)}>Close</button></div>{sum.points.map((p) => <div key={p.topic} className="mut" style={{ marginTop: 6 }}>• <b>{p.topic}:</b> {p.sentence}</div>)}</div>}
        {preview && <div className="tier-box" style={{ marginTop: 12, maxHeight: 280, overflowY: "auto" }}><div className="row" style={{ justifyContent: "space-between", marginBottom: 8 }}><b>{preview.name}</b><button className="gh" style={{ padding: "4px 10px", fontSize: 12 }} onClick={() => setPreview(null)}>Close</button></div>{preview.chunks.map((c, idx) => <div key={idx} className="mut" style={{ marginBottom: 10 }}><b>{c.topic}{c.page ? ` (p.${c.page})` : ""}</b><div>{c.text}</div></div>)}{preview.truncated && <p className="mut" style={{ marginTop: 8 }}>Showing the first {preview.chunks.length} of {preview.chunkCount} passages. Ask Pacely searches the full document.</p>}</div>}
      </div>
    </div>
  );
}
