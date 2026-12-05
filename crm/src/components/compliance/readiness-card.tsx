import Link from "next/link";
import { AlertTriangle, CheckCircle2, ShieldAlert } from "lucide-react";
import type { ReadinessIssue } from "@/lib/compliance-core";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

/** Feu vert / rouge réglementaire d'un chantier, à la date du vol. */
export function ReadinessCard({ ready, issues, at, compact = false }: { ready: boolean; issues: ReadinessIssue[]; at: Date | null; compact?: boolean }) {
  const blocks = issues.filter((i) => i.level === "block");
  const warns = issues.filter((i) => i.level === "warn");
  return (
    <Card className={ready ? "border-emerald-500/30" : "border-rose-500/40"}>
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-sm">
          {ready ? <CheckCircle2 className="h-4 w-4 text-emerald-600" /> : <ShieldAlert className="h-4 w-4 text-rose-600" />}
          {ready ? "Documents en règle pour voler" : `${blocks.length} point${blocks.length > 1 ? "s" : ""} bloquant${blocks.length > 1 ? "s" : ""} avant de voler`}
        </CardTitle>
        <p className="text-xs text-muted-foreground">Contrôlé à la date {at ? `du ${at.toLocaleDateString("fr-FR", { timeZone: "Europe/Paris", day: "numeric", month: "long" })}` : "d’aujourd’hui (date à fixer)"} : entreprise, pilote responsable et drone.</p>
      </CardHeader>
      {(issues.length > 0 && !compact) && (
        <CardContent className="space-y-1.5 text-sm">
          {[...blocks, ...warns].slice(0, 12).map((i, n) => (
            <p key={n} className={`flex items-start gap-2 ${i.level === "block" ? "text-rose-700" : "text-amber-800"}`}>
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span><span className="font-medium">{i.who}</span> · {i.label}</span>
            </p>
          ))}
          <Link href="/conformite" className="block pt-1 text-xs text-sky-700 hover:underline">Ouvrir la conformité</Link>
        </CardContent>
      )}
    </Card>
  );
}
