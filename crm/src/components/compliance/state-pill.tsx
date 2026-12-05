import { DOC_STATE_META, type DocState } from "@/lib/compliance-core";
import { cn } from "@/lib/utils";

export function StatePill({ state, className }: { state: DocState | "missing"; className?: string }) {
  const m = DOC_STATE_META[state];
  return <span className={cn("inline-flex shrink-0 items-center rounded px-1.5 py-0.5 text-[10px] font-medium", m.tone, className)}>{m.label}</span>;
}

export const fmtDate = (d: Date | string | null | undefined) => (d ? new Date(d).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric", timeZone: "Europe/Paris" }) : null);

/** Anneau de progression du dossier (pourcentage de pièces à jour). */
export function Ring({ percent, size = 44, light = false }: { percent: number; size?: number; light?: boolean }) {
  const r = (size - 6) / 2;
  const c = 2 * Math.PI * r;
  const color = percent >= 100 ? "#10b981" : percent >= 60 ? "#0091EB" : "#f43f5e";
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="shrink-0" role="img" aria-label={`${percent} % à jour`}>
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="currentColor" strokeOpacity={light ? 0.2 : 0.08} strokeWidth={5} />
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={5} strokeLinecap="round" strokeDasharray={`${(percent / 100) * c} ${c}`} transform={`rotate(-90 ${size / 2} ${size / 2})`} />
      <text x="50%" y="50%" dominantBaseline="central" textAnchor="middle" className={`${light ? "fill-white" : "fill-foreground"} text-[11px] font-semibold`}>{percent}%</text>
    </svg>
  );
}
