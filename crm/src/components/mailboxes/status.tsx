import { CheckCircle2, XCircle, CircleDashed } from "lucide-react";
import { cn } from "@/lib/utils";

export function ConnectionBadge({ label, status, error, className }: { label: string; status?: string | null; error?: string | null; className?: string }) {
  const ok = status === "OK";
  const ko = status === "ERROR";
  const Icon = ok ? CheckCircle2 : ko ? XCircle : CircleDashed;
  return (
    <span
      title={ko && error ? error : undefined}
      className={cn(
        "inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium ring-1",
        ok && "bg-emerald-500/10 text-emerald-700 ring-emerald-500/30",
        ko && "bg-rose-500/10 text-rose-700 ring-rose-500/30",
        !ok && !ko && "bg-black/[0.04] text-muted-foreground ring-black/10",
        className,
      )}
    >
      <Icon className="h-3 w-3" />
      {label} · {ok ? "connecté" : ko ? "erreur" : "non testé"}
    </span>
  );
}

export function formatDateTime(value?: Date | string | null) {
  if (!value) return "—";
  return new Date(value).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Paris" });
}
