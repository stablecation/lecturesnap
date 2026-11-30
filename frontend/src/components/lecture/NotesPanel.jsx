import { useEffect, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import "katex/dist/katex.min.css";
import { toast } from "sonner";
import { Check, Loader2, Pencil, Sparkles } from "lucide-react";
import { Textarea } from "@/components/ui/textarea";
import { errMsg } from "@/lib/api";

export default function NotesPanel({ api, lecture, onNotes }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(lecture.notes || "");
  const [busy, setBusy] = useState(false);
  useEffect(() => setDraft(lecture.notes || ""), [lecture.notes]);
  const count = lecture.snapshots.length;

  const generate = async () => {
    if (lecture.notes && !window.confirm("Replace your current notes with freshly generated ones?")) return;
    setBusy(true);
    try {
      const { data } = await api.post(`/lectures/${lecture.id}/notes/generate`, null, { timeout: 300000 });
      onNotes(data.notes);
      setEditing(false);
      toast.success("Study notes generated");
    } catch (e) { toast.error(errMsg(e)); }
    setBusy(false);
  };

  const save = async () => {
    try { await api.put(`/lectures/${lecture.id}/notes`, { notes: draft }); onNotes(draft); setEditing(false); toast.success("Notes saved"); }
    catch (e) { toast.error(errMsg(e)); }
  };

  return (
    <section className="rounded-2xl bg-[#111827] border border-slate-800 flex flex-col lg:max-h-[calc(100vh-7rem)]" data-testid="notes-panel">
      <div className="flex items-center gap-2 px-5 py-4 border-b border-slate-800">
        <Sparkles className="w-4 h-4 text-indigo-400" />
        <h2 className="font-display font-bold text-slate-100">Study notes</h2>
        <div className="ml-auto flex gap-2">
          {lecture.notes && !editing && <button onClick={() => setEditing(true)} data-testid="notes-edit-button" className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition-colors"><Pencil className="w-3.5 h-3.5" />Edit</button>}
          {editing && <button onClick={save} data-testid="notes-save-button" className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs bg-emerald-600 hover:bg-emerald-500 text-white transition-colors"><Check className="w-3.5 h-3.5" />Save</button>}
          <button onClick={generate} disabled={busy || !count} data-testid="notes-generate-button" className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white transition-colors">
            {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}{lecture.notes ? "Regenerate" : "Generate with AI"}
          </button>
        </div>
      </div>
      <div className="p-5 overflow-y-auto flex-1">
        {busy ? (
          <div className="space-y-3" data-testid="notes-loading">
            <p className="text-sm text-indigo-300">Reading {count} board page{count === 1 ? "" : "s"}… this can take a minute.</p>
            {[90, 70, 80, 55, 75].map((w, i) => <div key={i} className="h-3 rounded bg-slate-800 animate-pulse" style={{ width: `${w}%` }} />)}
          </div>
        ) : editing ? (
          <Textarea value={draft} onChange={(e) => setDraft(e.target.value)} className="min-h-[50vh] font-mono text-sm bg-[#0B0F19] border-slate-800" data-testid="notes-editor-textarea" />
        ) : lecture.notes ? (
          <div className="prose-notes" data-testid="notes-content"><ReactMarkdown remarkPlugins={[remarkMath]} rehypePlugins={[rehypeKatex]}>{lecture.notes}</ReactMarkdown></div>
        ) : (
          <div className="py-10 text-center" data-testid="notes-empty">
            <p className="text-slate-400 text-sm max-w-xs mx-auto">{count ? "Let AI read every board page and write structured notes — or start writing your own." : "Notes appear once the extension has captured some pages."}</p>
            <button onClick={() => setEditing(true)} data-testid="notes-write-own-button" className="mt-4 text-xs text-indigo-300 hover:text-indigo-200">Write my own notes</button>
          </div>
        )}
      </div>
    </section>
  );
}
