export const fmtTime = (t) => {
  t = Math.floor(t || 0);
  const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), s = t % 60;
  const pad = (n) => String(n).padStart(2, "0");
  return h ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
};

export const ytLink = (videoId, t) => `https://www.youtube.com/watch?v=${videoId}&t=${Math.floor(t || 0)}s`;
export const ytThumb = (videoId) => `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;

export const VARIANT_LABEL = { frame: "Best frame", composite: "Teacher-free", ai: "AI cleaned" };
export const bestVariant = (v) => (v.includes("ai") ? "ai" : v.includes("composite") ? "composite" : "frame");

export const fmtDate = (iso) => new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
