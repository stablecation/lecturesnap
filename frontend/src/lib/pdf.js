import { jsPDF } from "jspdf";
import { fetchSnapshotBlob } from "./api";
import { bestVariant, fmtTime, ytLink } from "./format";

const blobToDataUrl = async (url) => {
  const blob = await (await fetch(url)).blob();
  return new Promise((res) => { const r = new FileReader(); r.onload = () => res(r.result); r.readAsDataURL(blob); });
};

const imgSize = (dataUrl) => new Promise((res) => { const i = new Image(); i.onload = () => res([i.width, i.height]); i.src = dataUrl; });

function writeNotes(doc, notes, W, H, M) {
  doc.addPage("a4", "portrait");
  const pw = doc.internal.pageSize.getWidth(), ph = doc.internal.pageSize.getHeight();
  let y = M;
  doc.setFont("helvetica", "bold"); doc.setFontSize(18); doc.text("Study notes", M, y); y += 10;
  const line = (text, size, style, indent = 0) => {
    doc.setFont(style.includes("mono") ? "courier" : "helvetica", style.includes("bold") ? "bold" : "normal");
    doc.setFontSize(size);
    for (const l of doc.splitTextToSize(text, pw - M * 2 - indent)) {
      if (y > ph - M) { doc.addPage("a4", "portrait"); y = M; }
      doc.text(l, M + indent, y); y += size * 0.48;
    }
  };
  let inCode = false;
  for (const raw of notes.split("\n")) {
    const s = raw.replace(/\*\*(.+?)\*\*/g, "$1").replace(/`([^`]+)`/g, "$1").replace(/\$\$?/g, "").replace(/\\(cdot|times)/g, "×").replace(/\\frac\{([^}]*)\}\{([^}]*)\}/g, "($1)/($2)").replace(/\\([a-zA-Z]+)/g, "$1");
    if (s.trim().startsWith("```")) { inCode = !inCode; continue; }
    if (inCode) { line(s || " ", 9, "mono", 4); continue; }
    if (!s.trim()) { y += 2.5; continue; }
    const h = s.match(/^(#{1,4})\s+(.*)/);
    if (h) { y += 3; line(h[2], [0, 16, 13.5, 12, 11][h[1].length], "bold"); y += 1; continue; }
    const b = s.match(/^(\s*)[-*+]\s+(.*)/);
    if (b) { line(`•  ${b[2]}`, 10.5, "", 3 + b[1].length * 2); continue; }
    line(s, 10.5, "");
  }
}

export async function exportLecturePdf(api, lecture, onProgress) {
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
  const W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight(), M = 14;
  doc.setFillColor(11, 15, 25); doc.rect(0, 0, W, H, "F");
  doc.setTextColor(165, 180, 252); doc.setFont("helvetica", "bold"); doc.setFontSize(10);
  doc.text("LECTURESNAP · LECTURE HANDOUT", M, 28);
  doc.setTextColor(241, 245, 249); doc.setFontSize(26);
  doc.text(doc.splitTextToSize(lecture.title, W - M * 2), M, 44);
  doc.setFont("helvetica", "normal"); doc.setFontSize(12); doc.setTextColor(148, 163, 184);
  doc.text(`${lecture.channel || "YouTube"} · ${lecture.snapshots.length} board pages`, M, H - 30);
  doc.text(ytLink(lecture.video_id, 0), M, H - 22);

  const snaps = lecture.snapshots;
  for (let i = 0; i < snaps.length; i++) {
    onProgress?.(i + 1, snaps.length);
    const s = snaps[i];
    const data = await blobToDataUrl(await fetchSnapshotBlob(api, s.id, bestVariant(s.variants)));
    const [iw, ih] = await imgSize(data);
    doc.addPage("a4", "landscape");
    const maxW = W - M * 2, maxH = H - M * 2 - 10;
    const scale = Math.min(maxW / iw, maxH / ih);
    const w = iw * scale, h = ih * scale;
    doc.addImage(data, data.startsWith("data:image/png") ? "PNG" : "JPEG", (W - w) / 2, M, w, h);
    doc.setTextColor(71, 85, 105); doc.setFontSize(9); doc.setFont("helvetica", "normal");
    doc.text(`Page ${i + 1} of ${snaps.length}  ·  ${fmtTime(s.timestamp)}`, M, H - 8);
    doc.textWithLink("Watch this moment", W - M - 32, H - 8, { url: ytLink(lecture.video_id, s.timestamp) });
  }
  if (lecture.notes) { doc.setTextColor(20, 20, 20); writeNotes(doc, lecture.notes, W, H, 18); }
  doc.save(`${lecture.title.replace(/[^\w\s-]/g, "").trim().slice(0, 60) || "lecture"}.pdf`);
}
