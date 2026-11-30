import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { FileText, Layers, MoreVertical, Puzzle, Search, Sparkles, Trash2, Wand2 } from "lucide-react";
import { useUser } from "@clerk/react";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { errMsg, useApi } from "@/lib/api";
import { fmtDate, ytThumb } from "@/lib/format";

const Stat = ({ label, value, icon: Icon, testid }) => (
  <div className="p-5 rounded-2xl bg-[#111827] border border-slate-800" data-testid={testid}>
    <div className="flex items-center justify-between text-slate-500"><span className="text-xs uppercase tracking-wider">{label}</span><Icon className="w-4 h-4" /></div>
    <div className="font-display text-3xl font-extrabold text-slate-100 mt-3">{value}</div>
  </div>
);

function LectureCard({ lec, onDelete, i }) {
  return (
    <div className="group relative rise rounded-2xl overflow-hidden bg-[#111827] border border-slate-800 hover:border-indigo-500/50 transition-colors" style={{ animationDelay: `${i * 50}ms` }} data-testid={`lecture-card-${lec.id}`}>
      <Link to={`/lecture/${lec.id}`} data-testid={`lecture-card-link-${lec.id}`}>
        <div className="relative aspect-video overflow-hidden">
          <img src={ytThumb(lec.video_id)} alt="" className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-[1.03]" />
          <div className="absolute inset-0 bg-gradient-to-t from-[#111827] via-transparent" />
          <span className="absolute left-3 bottom-3 px-2 py-1 rounded-md bg-black/70 font-mono text-[11px] text-slate-200">{lec.snapshot_count} pages</span>
        </div>
        <div className="p-5 pr-12">
          <h3 className="font-display font-bold text-slate-100 leading-snug line-clamp-2">{lec.title}</h3>
          <p className="text-xs text-slate-500 mt-2">{lec.channel || "YouTube"} · {fmtDate(lec.updated_at)}</p>
          <div className="flex gap-2 mt-4">
            {lec.has_notes && <span className="px-2 py-0.5 rounded-full text-[11px] bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">Notes ready</span>}
            {lec.ai_count > 0 && <span className="px-2 py-0.5 rounded-full text-[11px] bg-indigo-500/10 text-indigo-300 border border-indigo-500/20">{lec.ai_count} AI cleaned</span>}
          </div>
        </div>
      </Link>
      <DropdownMenu>
        <DropdownMenuTrigger data-testid={`lecture-menu-${lec.id}`} className="absolute right-3 bottom-5 p-1.5 rounded-lg text-slate-500 hover:text-slate-100 hover:bg-slate-800 transition-colors">
          <MoreVertical className="w-4 h-4" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem asChild><Link to={`/lecture/${lec.id}`} data-testid={`lecture-open-${lec.id}`}><FileText className="w-4 h-4 mr-2" />Open lecture</Link></DropdownMenuItem>
          <DropdownMenuItem className="text-red-400" onClick={() => onDelete(lec)} data-testid={`lecture-delete-${lec.id}`}><Trash2 className="w-4 h-4 mr-2" />Delete</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}

const EmptyState = () => (
  <div className="rounded-2xl border border-dashed border-slate-700 p-10 sm:p-16 board-grid" data-testid="lectures-empty-state">
    <Puzzle className="w-8 h-8 text-indigo-400" />
    <h3 className="font-display text-xl font-bold text-slate-100 mt-5">No lectures captured yet</h3>
    <p className="text-slate-400 mt-2 max-w-lg">Install the Chrome extension, connect it with your code, then press <b className="text-slate-200">Start</b> on any YouTube lecture. Finished board pages land here automatically.</p>
    <Link to="/extension" data-testid="empty-install-extension-button" className="inline-flex mt-6 px-5 py-2.5 rounded-full bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-semibold transition-colors">Set up the extension</Link>
  </div>
);

export default function Dashboard() {
  const api = useApi();
  const { user } = useUser();
  const [lectures, setLectures] = useState(null);
  const [q, setQ] = useState("");

  useEffect(() => { api.get("/lectures").then((r) => setLectures(r.data)).catch((e) => { toast.error(errMsg(e)); setLectures([]); }); }, [api]);

  const filtered = useMemo(() => (lectures || []).filter((l) => `${l.title} ${l.channel}`.toLowerCase().includes(q.toLowerCase())), [lectures, q]);
  const totals = useMemo(() => (lectures || []).reduce((a, l) => ({ pages: a.pages + l.snapshot_count, ai: a.ai + l.ai_count, notes: a.notes + (l.has_notes ? 1 : 0) }), { pages: 0, ai: 0, notes: 0 }), [lectures]);

  const onDelete = async (lec) => {
    if (!window.confirm(`Delete "${lec.title}" and all its pages?`)) return;
    try { await api.delete(`/lectures/${lec.id}`); setLectures((ls) => ls.filter((l) => l.id !== lec.id)); toast.success("Lecture deleted"); }
    catch (e) { toast.error(errMsg(e)); }
  };

  return (
    <div className="space-y-10">
      <div className="flex flex-col sm:flex-row sm:items-end gap-4 justify-between rise">
        <div>
          <p className="font-mono text-xs uppercase tracking-[0.2em] text-indigo-400">Your library</p>
          <h1 className="font-display text-3xl sm:text-4xl font-extrabold tracking-tight text-slate-50 mt-2">
            {user?.firstName ? `${user.firstName}'s lectures` : "Lectures"}
          </h1>
        </div>
        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search lectures" className="pl-9 bg-[#111827] border-slate-800 rounded-full" data-testid="lecture-search-input" />
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Stat label="Lectures" value={lectures?.length ?? "–"} icon={Layers} testid="stat-lectures" />
        <Stat label="Board pages" value={lectures ? totals.pages : "–"} icon={FileText} testid="stat-pages" />
        <Stat label="AI cleaned" value={lectures ? totals.ai : "–"} icon={Wand2} testid="stat-ai-cleaned" />
        <Stat label="Notes ready" value={lectures ? totals.notes : "–"} icon={Sparkles} testid="stat-notes" />
      </div>

      {lectures === null ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">{[0, 1, 2].map((i) => <Skeleton key={i} className="aspect-[4/3] rounded-2xl bg-slate-800/60" />)}</div>
      ) : lectures.length === 0 ? <EmptyState /> : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6" data-testid="lecture-grid">
          {filtered.map((l, i) => <LectureCard key={l.id} lec={l} i={i} onDelete={onDelete} />)}
        </div>
      )}
    </div>
  );
}
