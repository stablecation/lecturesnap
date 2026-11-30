import { useState } from "react";
import { toast } from "sonner";
import { Clock, ExternalLink, Loader2, Maximize2, Play, Trash2, Wand2 } from "lucide-react";
import { errMsg, useSnapshotImage } from "@/lib/api";
import { VARIANT_LABEL, bestVariant, fmtTime, ytLink } from "@/lib/format";

export const OcclusionPill = ({ value }) => {
  const pct = Math.round((value || 0) * 100);
  const clear = pct <= 5;
  return (
    <span data-testid="snapshot-occlusion" className={`px-2 py-0.5 rounded-full text-[11px] font-mono border ${clear ? "text-emerald-400 bg-emerald-950/40 border-emerald-800" : "text-amber-400 bg-amber-950/40 border-amber-800"}`}>
      {clear ? "clear view" : `${pct}% blocked`}
    </span>
  );
};

export const VariantTabs = ({ variants, value, onChange, testid }) => (
  <div className="inline-flex p-0.5 rounded-full bg-[#0B0F19] border border-slate-800" data-testid={testid}>
    {variants.map((v) => (
      <button key={v} onClick={() => onChange(v)} data-testid={`${testid}-${v}`}
        className={`px-2.5 py-1 rounded-full text-[11px] font-medium transition-colors ${value === v ? "bg-slate-700 text-white" : "text-slate-400 hover:text-slate-200"}`}>
        {VARIANT_LABEL[v]}
      </button>
    ))}
  </div>
);

export default function SnapshotCard({ api, snap, index, videoId, onOpen, onSeek, onChange, onDelete }) {
  const [variant, setVariant] = useState(bestVariant(snap.variants));
  const [cleaning, setCleaning] = useState(false);
  const src = useSnapshotImage(api, snap.id, variant);

  const clean = async () => {
    setCleaning(true);
    try {
      const { data } = await api.post(`/snapshots/${snap.id}/clean`);
      onChange(data);
      setVariant("ai");
      toast.success("Teacher removed with AI");
    } catch (e) { toast.error(errMsg(e)); }
    setCleaning(false);
  };

  return (
    <div className="group rise rounded-2xl bg-[#111827] border border-slate-800 hover:border-slate-700 overflow-hidden transition-colors" style={{ animationDelay: `${Math.min(index, 8) * 40}ms` }} data-testid={`snapshot-card-${snap.id}`}>
      <button className="relative block w-full aspect-video bg-[#0B0F19] overflow-hidden" onClick={() => onOpen(snap, variant)} data-testid={`snapshot-open-${snap.id}`}>
        {src ? <img src={src} alt={`Board page ${index + 1}`} className="w-full h-full object-contain" /> : <div className="w-full h-full animate-pulse bg-slate-800/40" />}
        {cleaning && <div className="absolute inset-0 grid place-items-center bg-[#0B0F19]/70 backdrop-blur-sm"><span className="flex items-center gap-2 text-sm text-indigo-300"><Loader2 className="w-4 h-4 animate-spin" />Reconstructing board…</span></div>}
        <span className="absolute top-3 left-3 px-2 py-0.5 rounded-md bg-black/70 font-mono text-[11px] text-slate-200">P{String(index + 1).padStart(2, "0")}</span>
        <Maximize2 className="absolute top-3 right-3 w-4 h-4 text-white/0 group-hover:text-white/80 transition-colors" />
      </button>
      <div className="p-4 space-y-3">
        <div className="flex items-center gap-2 flex-wrap">
          <button onClick={() => onSeek(snap.timestamp)} data-testid={`snapshot-seek-${snap.id}`} className="inline-flex items-center gap-1.5 font-mono text-xs text-indigo-300 hover:text-indigo-200 transition-colors">
            <Clock className="w-3.5 h-3.5" />{fmtTime(snap.timestamp)}
          </button>
          <OcclusionPill value={snap.occlusion} />
          {snap.trigger !== "page" && <span className="text-[11px] text-slate-500 font-mono">{snap.trigger}</span>}
        </div>
        {snap.variants.length > 1 && <VariantTabs variants={snap.variants} value={variant} onChange={setVariant} testid={`snapshot-variant-${snap.id}`} />}
        <div className="flex items-center gap-1 pt-1">
          <button onClick={clean} disabled={cleaning} data-testid={`ai-remove-teacher-button-${snap.id}`} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold bg-indigo-600/90 hover:bg-indigo-500 disabled:opacity-50 text-white transition-colors">
            <Wand2 className="w-3.5 h-3.5" />{snap.variants.includes("ai") ? "Re-clean" : "AI remove teacher"}
          </button>
          <button onClick={() => onSeek(snap.timestamp)} title="Play here" data-testid={`snapshot-play-${snap.id}`} className="p-2 rounded-full text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"><Play className="w-3.5 h-3.5" /></button>
          <a href={ytLink(videoId, snap.timestamp)} target="_blank" rel="noreferrer" title="Open on YouTube" data-testid={`snapshot-youtube-link-${snap.id}`} className="p-2 rounded-full text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"><ExternalLink className="w-3.5 h-3.5" /></a>
          <button onClick={() => onDelete(snap)} title="Delete" data-testid={`snapshot-delete-${snap.id}`} className="ml-auto p-2 rounded-full text-slate-500 hover:text-red-400 hover:bg-red-950/40 transition-colors"><Trash2 className="w-3.5 h-3.5" /></button>
        </div>
      </div>
    </div>
  );
}
