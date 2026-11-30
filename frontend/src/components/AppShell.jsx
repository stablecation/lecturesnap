import { Link, NavLink } from "react-router-dom";
import { UserButton } from "@clerk/react";
import { Layers, Puzzle, ScanLine, Shield } from "lucide-react";
import { useMe } from "@/lib/api";

export const Logo = () => (
  <Link to="/" data-testid="nav-logo-link" className="flex items-center gap-2.5 group">
    <span className="relative grid place-items-center w-8 h-8 rounded-lg bg-indigo-600 overflow-hidden">
      <ScanLine className="w-4 h-4 text-white" />
      <span className="absolute inset-y-0 w-2 bg-white/30 blur-sm scan-line" />
    </span>
    <span className="font-display font-extrabold tracking-tight text-slate-100">LectureSnap</span>
  </Link>
);

const navCls = ({ isActive }) =>
  `flex items-center gap-2 px-3 py-1.5 rounded-full text-sm transition-colors duration-200 ${
    isActive ? "bg-slate-800 text-slate-100" : "text-slate-400 hover:text-slate-100"}`;

export default function AppShell({ children }) {
  const me = useMe();
  return (
    <div className="relative z-10 min-h-screen">
      <header className="sticky top-0 z-40 backdrop-blur-xl bg-[#0B0F19]/80 border-b border-slate-800/80">
        <div className="max-w-[1400px] mx-auto px-4 sm:px-8 h-16 flex items-center gap-4">
          <Logo />
          <nav className="flex items-center gap-1 ml-2 sm:ml-6">
            <NavLink to="/" end className={navCls} data-testid="nav-lectures-link">
              <Layers className="w-4 h-4" /><span className="hidden sm:inline">Lectures</span>
            </NavLink>
            <NavLink to="/extension" className={navCls} data-testid="nav-extension-link">
              <Puzzle className="w-4 h-4" /><span className="hidden sm:inline">Extension</span>
            </NavLink>
            {me?.role === "admin" && (
              <NavLink to="/admin" className={navCls} data-testid="nav-admin-link">
                <Shield className="w-4 h-4" /><span className="hidden sm:inline">Admin</span>
              </NavLink>
            )}
          </nav>
          <div className="ml-auto" data-testid="user-menu"><UserButton /></div>
        </div>
      </header>
      <main className="max-w-[1400px] mx-auto px-4 sm:px-8 py-8 sm:py-10">{children}</main>
    </div>
  );
}
