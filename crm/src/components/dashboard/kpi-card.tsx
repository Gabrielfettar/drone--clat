import * as React from "react";
import { ArrowDownRight, ArrowUpRight } from "lucide-react";
import { cn, formatCompactNumber } from "@/lib/utils";

interface Props {
  label: string;
  value: number | string;
  delta?: number; // percent
  hint?: string;
  icon?: React.ComponentType<{ className?: string }>;
  prefix?: string;
  suffix?: string;
  format?: "number" | "compact" | "raw";
  accent?: "gold" | "emerald" | "rose" | "sky" | "violet";
}

const ACCENT: Record<NonNullable<Props["accent"]>, string> = {
  gold:    "from-gold-500/20 to-gold-500/0 text-gold-600",
  emerald: "from-emerald-500/20 to-emerald-500/0 text-emerald-700",
  rose:    "from-rose-500/20 to-rose-500/0 text-rose-700",
  sky:     "from-sky-500/20 to-sky-500/0 text-sky-700",
  violet:  "from-violet-500/20 to-violet-500/0 text-violet-700",
};

export function KpiCard({
  label,
  value,
  delta,
  hint,
  icon: Icon,
  prefix,
  suffix,
  format = "raw",
  accent = "gold",
}: Props) {
  const display =
    typeof value === "number"
      ? format === "compact"
        ? formatCompactNumber(value)
        : value.toLocaleString()
      : value;

  return (
    <div className="stat-card group relative animate-in fade-in slide-in-from-bottom-2 duration-500">
      <div className={cn("absolute -top-px right-6 left-6 h-px bg-gradient-to-r from-transparent via-gold-400/50 to-transparent")} />
      <div className="flex items-start justify-between">
        <div>
          <p className="text-xs uppercase tracking-wider text-muted-foreground">{label}</p>
          <p className="mt-2 font-display text-3xl font-semibold tracking-tight">
            {prefix}
            {display}
            {suffix}
          </p>
        </div>
        {Icon && (
          <div className={cn("rounded-xl p-2.5 bg-gradient-to-br ring-1 ring-black/5", ACCENT[accent])}>
            <Icon className="h-5 w-5" />
          </div>
        )}
      </div>

      <div className="mt-3 flex items-center gap-2 text-xs">
        {typeof delta === "number" && (
          <span
            className={cn(
              "inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5",
              delta >= 0
                ? "bg-emerald-500/15 text-emerald-700 ring-1 ring-emerald-500/30"
                : "bg-rose-500/15 text-rose-700 ring-1 ring-rose-500/30"
            )}
          >
            {delta >= 0 ? <ArrowUpRight className="h-3 w-3" /> : <ArrowDownRight className="h-3 w-3" />}
            {Math.abs(delta).toFixed(1)}%
          </span>
        )}
        {hint && <span className="text-muted-foreground">{hint}</span>}
      </div>
    </div>
  );
}
