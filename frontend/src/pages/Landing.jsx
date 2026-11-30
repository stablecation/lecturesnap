import { Link } from "react-router-dom";
import { ArrowRight, Eraser, FileDown, ScanFace, Sparkles, StickyNote } from "lucide-react";
import { Logo } from "@/components/AppShell";

const STEPS = [
  { icon: ScanFace, t: "Sees the teacher", d: "On-device person detection marks exactly where the teacher stands, every frame." },
  { icon: StickyNote, t: "Waits for a full page", d: "It tracks the writing as it grows and notices the moment the page is cleared or turned." },
  { icon: Eraser, t: "Saves the clearest view", d: "The frame where the teacher hid the least — plus a teacher-free composite of the whole page." },
];

export default function Landing() {
  return (
    <div className="relative z-10 min-h-screen">
      <header className="max-w-[1300px] mx-auto px-5 sm:px-8 h-20 flex items-center">
        <Logo />
        <div className="ml-auto flex items-center gap-2">
          <Link to="/sign-in" data-testid="landing-signin-link" className="px-4 py-2 text-sm text-slate-300 hover:text-white transition-colors">Sign in</Link>
          <Link to="/sign-up" data-testid="landing-signup-button" className="px-4 py-2 text-sm rounded-full bg-indigo-600 hover:bg-indigo-500 text-white font-semibold transition-colors">Get started</Link>
        </div>
      </header>

      <section className="max-w-[1300px] mx-auto px-5 sm:px-8 pt-10 sm:pt-16 pb-20 grid lg:grid-cols-12 gap-12 items-center">
        <div className="lg:col-span-6 rise">
          <p className="font-mono text-xs uppercase tracking-[0.22em] text-indigo-400 mb-6">Chrome extension + notes workspace</p>
          <h1 className="font-display text-4xl sm:text-5xl lg:text-6xl font-extrabold tracking-tight text-slate-50 leading-[1.05]">
            Every board page.<br /><span className="text-indigo-400">Without the teacher</span> in the way.
          </h1>
          <p className="mt-6 text-base md:text-lg text-slate-400 max-w-xl leading-relaxed">
            Play any YouTube lecture. LectureSnap waits until each page of the board is fully written, then saves it
            at the moment the teacher blocks it the least. AI cleans what's left and writes your study notes.
          </p>
          <div className="mt-10 flex flex-wrap gap-3">
            <Link to="/sign-up" data-testid="hero-get-started-button" className="group inline-flex items-center gap-2 px-6 py-3 rounded-full bg-indigo-600 hover:bg-indigo-500 text-white font-semibold transition-colors">
              Start capturing <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-1" />
            </Link>
            <Link to="/sign-in" data-testid="hero-signin-button" className="px-6 py-3 rounded-full border border-slate-700 text-slate-200 hover:bg-slate-800 transition-colors">I have an account</Link>
          </div>
        </div>

        <div className="lg:col-span-6 relative rise" style={{ animationDelay: "120ms" }}>
          <div className="relative rounded-2xl overflow-hidden border border-slate-700/60 shadow-2xl shadow-indigo-950/40">
            <img src="https://images.unsplash.com/photo-1511629091441-ee46146481b6?crop=entropy&cs=srgb&fm=jpg&q=80&w=1400" alt="Teacher writing on a board" className="w-full aspect-[16/10] object-cover" />
            <div className="absolute left-[34%] top-[8%] w-[34%] h-[88%] border-2 border-amber-400/80 rounded-lg bg-amber-400/10">
              <span className="absolute -top-3 left-2 px-2 py-0.5 rounded bg-amber-400 text-[10px] font-mono font-semibold text-amber-950">TEACHER · 31%</span>
            </div>
            <div className="absolute inset-x-0 bottom-0 p-4 bg-gradient-to-t from-[#0B0F19] to-transparent">
              <div className="flex items-center gap-2 font-mono text-[11px] text-slate-300">
                <span className="w-2 h-2 rounded-full bg-amber-400" /> waiting for clear view · page 4
              </div>
            </div>
          </div>
          <div className="absolute -bottom-8 -left-4 sm:-left-10 w-48 sm:w-60 rounded-xl overflow-hidden border border-emerald-500/40 shadow-2xl bg-[#111827]">
            <img src="https://images.unsplash.com/photo-1453733190371-0a9bedd82893?crop=entropy&cs=srgb&fm=jpg&q=80&w=600" alt="Clean board" className="w-full aspect-video object-cover" />
            <div className="px-3 py-2 flex items-center justify-between text-[11px] font-mono">
              <span className="text-emerald-400">0% blocked</span><span className="text-slate-500">12:48</span>
            </div>
          </div>
        </div>
      </section>

      <section className="max-w-[1300px] mx-auto px-5 sm:px-8 py-20 border-t border-slate-800/80">
        <div className="grid md:grid-cols-3 gap-6">
          {STEPS.map(({ icon: Icon, t, d }, i) => (
            <div key={t} className="rise p-8 rounded-2xl bg-[#111827] border border-slate-800 hover:border-slate-700 transition-colors" style={{ animationDelay: `${200 + i * 90}ms` }}>
              <span className="font-mono text-xs text-slate-500">0{i + 1}</span>
              <Icon className="w-6 h-6 text-indigo-400 mt-4" />
              <h3 className="font-display text-lg font-bold text-slate-100 mt-4">{t}</h3>
              <p className="text-sm text-slate-400 mt-2 leading-relaxed">{d}</p>
            </div>
          ))}
        </div>
        <div className="mt-6 grid md:grid-cols-2 gap-6">
          <div className="p-8 rounded-2xl border border-slate-800 bg-gradient-to-br from-indigo-950/40 to-transparent">
            <Sparkles className="w-6 h-6 text-indigo-300" />
            <h3 className="font-display text-lg font-bold text-slate-100 mt-4">AI notes from the board</h3>
            <p className="text-sm text-slate-400 mt-2">Gemini reads every page — formulas, diagrams, worked examples — and writes structured notes you can edit.</p>
          </div>
          <div className="p-8 rounded-2xl border border-slate-800 bg-[#111827]">
            <FileDown className="w-6 h-6 text-emerald-400" />
            <h3 className="font-display text-lg font-bold text-slate-100 mt-4">One-click PDF handout</h3>
            <p className="text-sm text-slate-400 mt-2">All board pages with timestamps and links back to the video, followed by your notes.</p>
          </div>
        </div>
      </section>
    </div>
  );
}
