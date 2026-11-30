import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { toast } from "sonner";
import { ArrowLeft, ExternalLink, FileDown, Loader2 } from "lucide-react";
import { errMsg, useApi } from "@/lib/api";
import { ytLink } from "@/lib/format";
import { exportLecturePdf } from "@/lib/pdf";
import SnapshotCard from "@/components/lecture/SnapshotCard";
import Lightbox from "@/components/lecture/Lightbox";
import NotesPanel from "@/components/lecture/NotesPanel";

export default function LecturePage() {
  const { id } = useParams();
  const api = useApi();
  const navigate = useNavigate();
  const [lecture, setLecture] = useState(null);
  const [seek, setSeek] = useState(0);
  const [lightbox, setLightbox] = useState(null);
  const [exporting, setExporting] = useState(null);

  useEffect(() => {
    api.get(`/lectures/${id}`).then((r) => setLecture(r.data)).catch((e) => { toast.error(errMsg(e)); navigate("/"); });
  }, [api, id, navigate]);

  if (!lecture) return <div className="grid place-items-center py-32"><Loader2 className="w-6 h-6 animate-spin text-indigo-400" /></div>;
  const snaps = lecture.snapshots;

  const updateSnap = (s) => setLecture((l) => ({ ...l, snapshots: l.snapshots.map((x) => (x.id === s.id ? s : x)) }));
  const deleteSnap = async (s) => {
    try { await api.delete(`/snapshots/${s.id}`); setLecture((l) => ({ ...l, snapshots: l.snapshots.filter((x) => x.id !== s.id) })); toast.success("Page removed"); }
    catch (e) { toast.error(errMsg(e)); }
  };
  const doSeek = (t) => { setSeek(Math.floor(t)); window.scrollTo({ top: 0, behavior: "smooth" }); };
  const exportPdf = async () => {
    setExporting([0, snaps.length]);
    try { await exportLecturePdf(api, lecture, (a, b) => setExporting([a, b])); toast.success("PDF exported"); }
    catch (e) { toast.error(errMsg(e)); }
    setExporting(null);
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col md:flex-row md:items-end gap-4 rise">
        <div className="min-w-0">
          <Link to="/" data-testid="lecture-back-link" className="inline-flex items-center gap-1.5 text-sm text-slate-400 hover:text-slate-100 transition-colors"><ArrowLeft className="w-4 h-4" />All lectures</Link>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-50 mt-3 leading-tight" data-testid="lecture-title">{lecture.title}</h1>
          <p className="text-sm text-slate-500 mt-2">{lecture.channel || "YouTube"} · <span className="font-mono" data-testid="lecture-page-count">{snaps.length} board pages</span></p>
        </div>
        <div className="md:ml-auto flex gap-2 shrink-0">
          <a href={ytLink(lecture.video_id, 0)} target="_blank" rel="noreferrer" data-testid="lecture-youtube-link" className="inline-flex items-center gap-2 px-4 py-2.5 rounded-full text-sm border border-slate-700 text-slate-200 hover:bg-slate-800 transition-colors"><ExternalLink className="w-4 h-4" />YouTube</a>
          <button onClick={exportPdf} disabled={!snaps.length || !!exporting} data-testid="export-pdf-button" className="inline-flex items-center gap-2 px-4 py-2.5 rounded-full text-sm font-semibold bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white transition-colors">
            {exporting ? <><Loader2 className="w-4 h-4 animate-spin" />{exporting[0]}/{exporting[1]}</> : <><FileDown className="w-4 h-4" />Export PDF</>}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 space-y-6">
          <div className="rounded-2xl overflow-hidden border border-slate-800 bg-black aspect-video">
            <iframe key={seek} title="Lecture video" data-testid="lecture-video-embed" className="w-full h-full"
              src={`https://www.youtube.com/embed/${lecture.video_id}?start=${seek}${seek ? "&autoplay=1" : ""}`}
              allow="autoplay; encrypted-media; picture-in-picture" allowFullScreen />
          </div>
          {snaps.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-700 p-10 text-slate-400 text-sm" data-testid="snapshots-empty">No pages yet. Open this video on YouTube and press Start in the LectureSnap overlay.</div>
          ) : (
            <div className="grid sm:grid-cols-2 gap-5" data-testid="snapshot-gallery">
              {snaps.map((s, i) => (
                <SnapshotCard key={s.id} api={api} snap={s} index={i} videoId={lecture.video_id}
                  onOpen={() => setLightbox(i)} onSeek={doSeek} onChange={updateSnap} onDelete={deleteSnap} />
              ))}
            </div>
          )}
        </div>
        <div className="lg:col-span-5 lg:sticky lg:top-24">
          <NotesPanel api={api} lecture={lecture} onNotes={(notes) => setLecture((l) => ({ ...l, notes }))} />
        </div>
      </div>
      <Lightbox api={api} snaps={snaps} index={lightbox} setIndex={setLightbox} />
    </div>
  );
}
