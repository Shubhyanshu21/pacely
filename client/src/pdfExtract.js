// Rebuild PDF lines from text item Y coordinates so headings survive into server-side chunkText().
function pdfPageText(items) {
  let out = "", lastY = null;
  for (const item of items || []) {
    const str = String(item.str || "");
    if (!str) continue;
    const y = Array.isArray(item.transform) ? item.transform[5] : null;
    if (lastY !== null && y !== null && Math.abs(y - lastY) > 2) out += "\n";
    else if (out && !out.endsWith("\n") && !out.endsWith(" ")) out += " ";
    out += str;
    if (y !== null) lastY = y;
  }
  return out.split("\n").map((l) => l.replace(/[ \t]+/g, " ").trim()).join("\n");
}

// Extract text per page in the browser so PDFs up to 50 MB bypass serverless 4.5 MB request limits.
export async function extractPdfPages(file, onProgress) {
  const buf = await file.arrayBuffer();
  const header = new TextDecoder("ascii").decode(buf.slice(0, 5));
  if (header !== "%PDF-") {
    throw new Error("File does not appear to be a valid PDF");
  }
  const [pdfjsLib, workerMod] = await Promise.all([
    import("pdfjs-dist"),
    import("pdfjs-dist/build/pdf.worker.min.mjs?url"),
  ]);
  pdfjsLib.GlobalWorkerOptions.workerSrc = workerMod.default;
  const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(buf) });
  try {
    const doc = await loadingTask.promise;
    const pages = [];
    for (let i = 1; i <= doc.numPages; i++) {
      if (onProgress && (i === 1 || i % 5 === 0 || i === doc.numPages)) {
        onProgress(i, doc.numPages);
      }
      const page = await doc.getPage(i);
      const content = await page.getTextContent();
      const text = pdfPageText(content.items);
      if (text) pages.push({ page: i, text });
    }
    return pages;
  } catch (e) {
    if (e && e.message === "File does not appear to be a valid PDF") throw e;
    throw new Error("Could not read this PDF file");
  } finally {
    if (typeof loadingTask?.destroy === "function") {
      await loadingTask.destroy().catch(() => {});
    }
  }
}
