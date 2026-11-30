import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, ZoomIn, ZoomOut } from "lucide-react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { useSnapshotImage } from "@/lib/api";
import { bestVariant, fmtTime } from "@/lib/format";
import { OcclusionPill, VariantTabs } from "./SnapshotCard";

export default function Lightbox({ api, snaps, index, setIndex }) {
  const snap = index == null ? null : snaps[index];
  const [variant, setVariant] = useState(null);
  const [zoom, setZoom] = useState(false);
  useEffect(() => { if (snap) setVariant(bestVariant(snap.variants)); setZoom(false); }, [snap]);
  const src = useSnapshotImage(api, snap?.id, snap && variant && snap.variants.includes(variant) ? variant : null);

  useEffect(() => {
    if (index == null) return;
    const onKey = (e) => {
      if (e.key === "ArrowRight") setIndex((i) => Math.min(snaps.length - 1, i + 1));
      if (e.key === "ArrowLeft") setIndex((i) => Math.max(0, i - 1));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [index, snaps.length, setIndex]);

  return (
    <Dialog open={!!snap} onOpenChange={(o) => !o && setIndex(null)}>
      <DialogContent className="max-w-[96vw] w-[1400px] p-0 bg-[#0B0F19] border-slate-800 overflow-hidden" data-testid="snapshot-lightbox">
        {snap && <>
          <div className="flex flex-wrap items-center gap-3 px-5 py-3 border-b border-slate-800 pr-12">
            <DialogTitle className="font-display text-base text-slate-100">Page {index + 1} <span className="text-slate-500 font-mono text-xs ml-2">{fmtTime(snap.timestamp)}</span></DialogTitle>
            <OcclusionPill value={snap.occlusion} />
            {snap.variants.length > 1 && <VariantTabs variants={snap.variants} value={variant} onChange={setVariant} testid="lightbox-variant" />}
            <button onClick={() => setZoom((z) => !z)} data-testid="lightbox-zoom-button" className="ml-auto p-2 rounded-full text-slate-400 hover:text-white hover:bg-slate-800 transition-colors">
              {zoom ? <ZoomOut className="w-4 h-4" /> : <ZoomIn className="w-4 h-4" />}
            </button>
          </div>
          <div className={`relative max-h-[78vh] ${zoom ? "overflow-auto" : "overflow-hidden"} bg-black`}>
            {src ? <img src={src} alt="" data-testid="lightbox-snapshot-image" onClick={() => setZoom((z) => !z)}
              className={`${zoom ? "max-w-none w-[200%] cursor-zoom-out" : "w-full max-h-[78vh] object-contain cursor-zoom-in"}`} />
              : <div className="aspect-video animate-pulse bg-slate-900" />}
          </div>
          <div className="flex justify-between px-5 py-3 border-t border-slate-800">
            <button disabled={index === 0} onClick={() => setIndex(index - 1)} data-testid="lightbox-prev-button" className="inline-flex items-center gap-1 text-sm text-slate-300 disabled:opacity-30 hover:text-white"><ChevronLeft className="w-4 h-4" />Previous</button>
            <span className="font-mono text-xs text-slate-500">{index + 1} / {snaps.length}</span>
            <button disabled={index === snaps.length - 1} onClick={() => setIndex(index + 1)} data-testid="lightbox-next-button" className="inline-flex items-center gap-1 text-sm text-slate-300 disabled:opacity-30 hover:text-white">Next<ChevronRight className="w-4 h-4" /></button>
          </div>
        </>}
      </DialogContent>
    </Dialog>
  );
}
