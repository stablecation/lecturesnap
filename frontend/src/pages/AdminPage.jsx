import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { CheckCircle2, ExternalLink, Github, Loader2, Shield, XCircle } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Progress } from "@/components/ui/progress";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { errMsg, useApi } from "@/lib/api";
import { fmtDate } from "@/lib/format";

const Toggle = ({ id, label, hint, checked, onChange }) => (
  <label htmlFor={id} className="flex items-start justify-between gap-4 py-3 border-t border-slate-800 cursor-pointer">
    <span><span className="block text-sm text-slate-200">{label}</span><span className="block text-xs text-slate-500 mt-0.5">{hint}</span></span>
    <Switch id={id} checked={checked} onCheckedChange={onChange} data-testid={`${id}-switch`} />
  </label>
);

function GithubExport({ api }) {
  const [status, setStatus] = useState(null);
  const [form, setForm] = useState({ repo: "lecturesnap", private: true, include_data: true, include_images: true });
  const [job, setJob] = useState(null);
  const poll = useRef(null);

  const load = useCallback(() => api.get("/admin/github/status").then((r) => {
    setStatus(r.data);
    const running = r.data.jobs.find((j) => j.status === "running");
    setJob(running || r.data.jobs[0] || null);
  }).catch((e) => toast.error(errMsg(e))), [api]);
  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    clearInterval(poll.current);
    if (job?.status !== "running") return;
    poll.current = setInterval(async () => {
      try {
        const { data } = await api.get(`/admin/github/jobs/${job.id}`);
        setJob(data);
        if (data.status === "complete") toast.success("Exported to GitHub");
        if (data.status === "failed") toast.error(data.error || "Export failed");
      } catch {}
    }, 1500);
    return () => clearInterval(poll.current);
  }, [api, job?.id, job?.status]);

  const start = async () => {
    try { const { data } = await api.post("/admin/github/export", form); setJob(data); }
    catch (e) { toast.error(errMsg(e)); }
  };
  const running = job?.status === "running";

  return (
    <section className="p-6 sm:p-8 rounded-2xl bg-[#111827] border border-slate-800" data-testid="github-export-card">
      <div className="flex items-center gap-3">
        <span className="grid place-items-center w-10 h-10 rounded-xl bg-slate-800"><Github className="w-5 h-5 text-slate-100" /></span>
        <div>
          <h2 className="font-display text-lg font-bold text-slate-100">Export everything to GitHub</h2>
          <p className="text-sm text-slate-400">Web app, backend, Chrome extension, database data and board images — in one commit.</p>
        </div>
        <span data-testid="github-configured-status" className={`ml-auto shrink-0 whitespace-nowrap px-2.5 py-1 rounded-full text-[11px] font-mono border ${status?.configured ? "text-emerald-400 bg-emerald-950/40 border-emerald-800" : "text-amber-400 bg-amber-950/40 border-amber-800"}`}>
          {status ? (status.configured ? `@${status.account}` : "not connected") : "…"}
        </span>
      </div>
      {status && !status.configured && (
        <p className="mt-4 text-xs text-amber-400" data-testid="github-connect-hint">{status.error || "Connect your GitHub account in the builder chat to turn this on."}</p>
      )}

      <div className="mt-6 grid gap-2">
        <label className="text-xs uppercase tracking-wider text-slate-500" htmlFor="gh-repo">Repository</label>
        <Input id="gh-repo" value={form.repo} onChange={(e) => setForm({ ...form, repo: e.target.value.trim() })} placeholder="repo-name or owner/repo" className="bg-[#0B0F19] border-slate-800 font-mono" data-testid="github-repo-input" />
        <p className="text-xs text-slate-500">Created automatically if it does not exist. Secrets (.env values) are never exported — only key names.</p>
      </div>
      <div className="mt-4">
        <Toggle id="gh-private" label="Private repository" hint="Only applies when the repository is created" checked={form.private} onChange={(v) => setForm({ ...form, private: v })} />
        <Toggle id="gh-data" label="Include database data" hint="Lectures, snapshots and notes, users as JSON" checked={form.include_data} onChange={(v) => setForm({ ...form, include_data: v, include_images: v && form.include_images })} />
        <Toggle id="gh-images" label="Include board images" hint="Every captured page (frame, teacher-free, AI cleaned)" checked={form.include_images} onChange={(v) => setForm({ ...form, include_images: v, include_data: v || form.include_data })} />
      </div>
      <button onClick={start} disabled={!status?.configured || running || !form.repo} data-testid="github-export-button"
        className="mt-6 inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white text-sm font-semibold transition-colors">
        {running ? <Loader2 className="w-4 h-4 animate-spin" /> : <Github className="w-4 h-4" />}{running ? "Exporting…" : "Export to GitHub"}
      </button>

      {job && (
        <div className="mt-6 p-4 rounded-xl bg-[#0B0F19] border border-slate-800" data-testid="github-export-job">
          <div className="flex items-center gap-2 text-sm">
            {job.status === "complete" ? <CheckCircle2 className="w-4 h-4 text-emerald-400" /> : job.status === "failed" ? <XCircle className="w-4 h-4 text-red-400" /> : <Loader2 className="w-4 h-4 animate-spin text-indigo-400" />}
            <span className="text-slate-200" data-testid="github-export-message">{job.message}</span>
            <span className="ml-auto font-mono text-xs text-slate-500">{job.repo}{job.file_count ? ` · ${job.file_count} files` : ""}</span>
          </div>
          {running && <Progress value={job.progress} className="mt-3 h-1.5" />}
          {job.error && <p className="mt-2 text-xs text-red-400" data-testid="github-export-error">{job.error}</p>}
          {job.repository && <a href={job.repository} target="_blank" rel="noreferrer" data-testid="github-export-repo-link" className="mt-3 inline-flex items-center gap-1.5 text-sm text-indigo-300 hover:text-indigo-200">Open repository<ExternalLink className="w-3.5 h-3.5" /></a>}
        </div>
      )}
    </section>
  );
}

function UsersTable({ api }) {
  const [data, setData] = useState(null);
  useEffect(() => { api.get("/users").then((r) => setData(r.data)).catch((e) => toast.error(errMsg(e))); }, [api]);
  const change = async (uid, role) => {
    try { await api.patch(`/users/${uid}/role`, { role }); setData((d) => ({ ...d, users: d.users.map((u) => (u.user_id === uid ? { ...u, role } : u)) })); toast.success("Role updated"); }
    catch (e) { toast.error(errMsg(e)); }
  };
  return (
    <section className="p-6 sm:p-8 rounded-2xl bg-[#111827] border border-slate-800" data-testid="users-card">
      <h2 className="font-display text-lg font-bold text-slate-100">Users</h2>
      <div className="mt-4 divide-y divide-slate-800">
        {!data ? <Loader2 className="w-4 h-4 animate-spin text-slate-500" /> : data.users.map((u) => (
          <div key={u.user_id} className="flex items-center gap-3 py-3" data-testid={`user-row-${u.user_id}`}>
            <div className="min-w-0 flex-1"><p className="text-sm text-slate-200 truncate">{u.email || u.user_id}</p><p className="text-xs text-slate-500">{u.created_at ? `joined ${fmtDate(u.created_at)}` : ""}</p></div>
            <Select value={u.role} onValueChange={(r) => change(u.user_id, r)}>
              <SelectTrigger className="w-32 bg-[#0B0F19] border-slate-800" data-testid={`user-role-select-${u.user_id}`}><SelectValue /></SelectTrigger>
              <SelectContent>{data.roles.map((r) => <SelectItem key={r} value={r}>{r}</SelectItem>)}</SelectContent>
            </Select>
          </div>
        ))}
      </div>
    </section>
  );
}

export default function AdminPage() {
  const api = useApi();
  return (
    <div className="space-y-8">
      <div className="rise">
        <p className="font-mono text-xs uppercase tracking-[0.2em] text-indigo-400 flex items-center gap-2"><Shield className="w-3.5 h-3.5" />Admin</p>
        <h1 className="font-display text-3xl sm:text-4xl font-extrabold tracking-tight text-slate-50 mt-2">Workspace settings</h1>
      </div>
      <div className="grid lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7"><GithubExport api={api} /></div>
        <div className="lg:col-span-5"><UsersTable api={api} /></div>
      </div>
    </div>
  );
}
