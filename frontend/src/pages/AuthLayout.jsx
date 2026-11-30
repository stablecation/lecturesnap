import { Logo } from "@/components/AppShell";

export default function AuthLayout({ children }) {
  return (
    <div className="relative z-10 min-h-screen grid lg:grid-cols-2">
      <div className="hidden lg:flex flex-col justify-between p-12 border-r border-slate-800 board-grid relative overflow-hidden">
        <Logo />
        <div className="max-w-md">
          <p className="font-mono text-xs uppercase tracking-[0.2em] text-indigo-400 mb-4">Every board. Every page.</p>
          <h2 className="font-display text-4xl font-extrabold tracking-tight text-slate-100 leading-tight">
            Watch the lecture.<br />We keep the board.
          </h2>
          <p className="mt-4 text-slate-400 leading-relaxed">
            Sign in to see the clean board pages your extension captured and turn them into notes.
          </p>
        </div>
        <img src="https://images.unsplash.com/photo-1453733190371-0a9bedd82893?crop=entropy&cs=srgb&fm=jpg&q=80&w=1200"
          alt="" className="absolute -right-24 bottom-0 w-[70%] opacity-20 rotate-[-4deg] rounded-2xl" />
      </div>
      <div className="flex items-center justify-center p-6">{children}</div>
    </div>
  );
}
