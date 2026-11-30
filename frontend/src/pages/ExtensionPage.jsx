import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { CheckCircle2, Copy, Download, Eye, EyeOff, RefreshCw, Wifi, WifiOff } from "lucide-react";
import { BACKEND_URL, errMsg, useApi } from "@/lib/api";

const STEPS = [
  ["Download & unzip", "Get the extension package below and unzip it to a folder you'll keep."],
  ["Load it in Chrome", <>Open <code className="font-mono text-indigo-300">chrome://extensions</code>, turn on <b>Developer mode</b>, click <b>Load unpacked</b> and pick the unzipped folder.</>],
  ["Connect your account", "Click the LectureSnap icon in the toolbar and paste the connection code from this page."],
  ["Capture a lecture", <>Open a YouTube lecture and press <b>Start</b> in the overlay (bottom-left) or the popup. Let it play — pages save themselves.</>],
];

const HOW = [
  ["Person detection", "An on-device model marks the teacher in every frame (falls back to motion tracking)."],
  ["Page tracking", "Ink on the board is tracked as it grows. When most of it disappears or the scene changes, the page is complete."],
  ["Best moment", "Of all frames on that page, it keeps the one showing the most writing with the least teacher."],
  ["Teacher-free composite", "Board pixels are remembered whenever visible, so the composite shows the page with the teacher removed."],
];

export default function ExtensionPage() {
  const api = useApi();
  const [token, setToken] = useState(null);
  const [show, setShow] = useState(false);
  const [ping, setPing] = useState(null);

  const code = token ? btoa(JSON.stringify({ api: BACKEND_URL, key: token })) : "";
  const load = useCallback(() => {
    api.get("/extension/key").then((r) => setToken(r.data.token)).catch((e) => toast.error(errMsg(e)));
    api.get("/extension/ping").then((r) => setPing(r.data)).catch(() => setPing(null));
  }, [api]);
  useEffect(load, [load]);

  const copy = async () => { await navigator.clipboard.writeText(code); toast.success("Connection code copied"); };
  const rotate = async () => {
    if (!window.confirm("Create a new code? The extension will need to be reconnected.")) return;
    try { const { data } = await api.post("/extension/key/rotate"); setToken(data.token); toast.success("New code created"); }
    catch (e) { toast.error(errMsg(e)); }
  };
  const seen = ping?.last_seen ? new Date(ping.last_seen) : null;

  return (
    <div className="grid lg:grid-cols-12 gap-8">
      <div className="lg:col-span-7 space-y-8">
        <div className="rise">
          <p className="font-mono text-xs uppercase tracking-[0.2em] text-indigo-400">Chrome extension</p>
          <h1 className="font-display text-3xl sm:text-4xl font-extrabold tracking-tight text-slate-50 mt-2">Set up the capture extension</h1>
          <p className="text-slate-400 mt-3 max-w-xl">Four steps, about two minutes. Works in Chrome, Edge, Brave and Arc.</p>
        </div>
        <ol className="space-y-3">
          {STEPS.map(([t, d], i) => (
            <li key={t} className="rise flex gap-5 p-6 rounded-2xl bg-[#111827] border border-slate-800" style={{ animationDelay: `${i * 70}ms` }} data-testid={`extension-step-${i + 1}`}>
              <span className="font-mono text-sm text-indigo-400 pt-0.5">0{i + 1}</span>
              <div className="flex-1">
                <h3 className="font-display font-bold text-slate-100">{t}</h3>
                <p className="text-sm text-slate-400 mt-1 leading-relaxed">{d}</p>
                {i === 0 && <a href="/lecturesnap-extension.zip" download data-testid="extension-download-zip-button" className="inline-flex items-center gap-2 mt-4 px-5 py-2.5 rounded-full bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-semibold transition-colors"><Download className="w-4 h-4" />Download extension (.zip)</a>}
              </div>
            </li>
          ))}
        </ol>
      </div>

      <div className="lg:col-span-5 space-y-6 lg:pt-24">
        <div className="p-6 rounded-2xl backdrop-blur-xl bg-[#0F172A]/70 border border-slate-700/50" data-testid="connection-code-card">
          <div className="flex items-center justify-between">
            <h3 className="font-display font-bold text-slate-100">Connection code</h3>
            <span data-testid="extension-status" className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-mono border ${seen ? "text-emerald-400 bg-emerald-950/40 border-emerald-800" : "text-slate-400 border-slate-700"}`}>
              {seen ? <Wifi className="w-3 h-3" /> : <WifiOff className="w-3 h-3" />}{seen ? `seen ${seen.toLocaleString()}` : "not connected yet"}
            </span>
          </div>
          <p className="text-sm text-slate-400 mt-2">Private to you — anyone with it can add pages to your library.</p>
          <div className="mt-4 p-3 rounded-xl bg-[#0B0F19] border border-slate-800 font-mono text-xs text-slate-300 break-all min-h-[64px]" data-testid="connection-code-value">
            {code ? (show ? code : code.slice(0, 18) + "•".repeat(28)) : "…"}
          </div>
          <div className="flex gap-2 mt-4">
            <button onClick={copy} disabled={!code} data-testid="copy-connection-code-button" className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-semibold transition-colors"><Copy className="w-4 h-4" />Copy</button>
            <button onClick={() => setShow((s) => !s)} data-testid="toggle-connection-code-button" className="p-2 rounded-full border border-slate-700 text-slate-300 hover:bg-slate-800 transition-colors">{show ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}</button>
            <button onClick={rotate} data-testid="rotate-connection-code-button" className="ml-auto inline-flex items-center gap-2 px-3 py-2 rounded-full text-xs text-slate-400 hover:text-slate-100 transition-colors"><RefreshCw className="w-3.5 h-3.5" />New code</button>
          </div>
        </div>
        <div className="p-6 rounded-2xl bg-[#111827] border border-slate-800">
          <h3 className="font-display font-bold text-slate-100">How it picks the moment</h3>
          <ul className="mt-4 space-y-4">
            {HOW.map(([t, d]) => (
              <li key={t} className="flex gap-3"><CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" /><div><p className="text-sm font-semibold text-slate-200">{t}</p><p className="text-sm text-slate-400 mt-0.5">{d}</p></div></li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
