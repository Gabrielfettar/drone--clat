import Link from "next/link";
import { Zap, Clock, PauseCircle, AlertTriangle } from "lucide-react";
import { prisma } from "@/lib/db";
import { auth } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { KpiCard } from "@/components/dashboard/kpi-card";
import { AutomationSwitch } from "@/components/automations/automation-switch";
import { AUTOMATION_RULES, describeStepResult, ruleEnabled } from "@/lib/automation-rules";
import { disabledAutomations } from "@/lib/automations";
import type { Role } from "@prisma/client";

export const dynamic = "force-dynamic";

const fmt = (d: Date) => d.toLocaleString("fr-FR", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Paris" });
const TONE = { ok: "text-emerald-600", off: "text-muted-foreground", error: "text-red-500", idle: "text-muted-foreground" } as const;

export default async function AutomationsPage() {
  const session = await auth();
  const role = session?.user?.role as Role | undefined;
  if (!session?.user || !can(role, "automation.read")) return <p className="text-sm text-muted-foreground">Accès refusé.</p>;
  const canToggle = can(role, "settings.write");
  // Le détail des exécutions cite des clients : réservé à ceux qui voient tous les prospects.
  const canSeeDetails = can(role, "lead.read.all");
  const since = new Date(Date.now() - 30 * 86_400_000);

  const [disabled, counts, recent, lease] = await Promise.all([
    disabledAutomations(),
    prisma.auditLog.groupBy({ by: ["entityId"], where: { action: "automation.run", createdAt: { gte: since } }, _count: true }),
    canSeeDetails
      ? prisma.auditLog.findMany({ where: { action: "automation.run" }, orderBy: { createdAt: "desc" }, take: 300, select: { entityId: true, createdAt: true, metadata: true } })
      : Promise.resolve([]),
    prisma.schedulerLease.findUnique({ where: { id: "outreach" } }),
  ]);

  const countOf = (id: string) => counts.find((c) => c.entityId === id)?._count ?? 0;
  const recentOf = (id: string) => recent.filter((r) => r.entityId === id).slice(0, 3);
  const lastResult = (lease?.lastResult ?? {}) as Record<string, unknown>;
  const schedulerOff = process.env.OUTREACH_SCHEDULER === "off";
  const activeCount = AUTOMATION_RULES.filter((r) => ruleEnabled(disabled, r.id)).length;
  const totalRuns = counts.reduce((s, c) => s + c._count, 0);
  const errors = AUTOMATION_RULES.filter((r) => r.step && describeStepResult(lastResult[r.step]).tone === "error").length;
  const groups = [...new Set(AUTOMATION_RULES.map((r) => r.group))];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-semibold tracking-tight">Automatisations</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Tout ce que le CRM fait tout seul, et où en voir le résultat. {canToggle ? "Un interrupteur coupe une règle immédiatement, sans rien effacer." : "Seul un administrateur peut couper une règle."}
        </p>
      </div>

      {schedulerOff && (
        <div className="flex items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
          <span>Le cycle automatique est arrêté sur le serveur (réglage OUTREACH_SCHEDULER=off) : les règles « toutes les 10 min » ne tournent pas.</span>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard label="Règles actives" value={`${activeCount} / ${AUTOMATION_RULES.length}`} icon={Zap} />
        <KpiCard label="Actions faites (30 jours)" value={totalRuns} icon={Zap} />
        <KpiCard label="Dernier cycle automatique" value={lease?.lastRunAt ? fmt(lease.lastRunAt) : "—"} icon={Clock} />
        <KpiCard label="Étapes en erreur" value={errors} icon={errors ? AlertTriangle : PauseCircle} />
      </div>

      {groups.map((g) => (
        <section key={g} className="space-y-2">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">{g}</h2>
          <Card>
            <CardContent className="divide-y divide-black/5 p-0">
              {AUTOMATION_RULES.filter((r) => r.group === g).map((r) => {
                const on = ruleEnabled(disabled, r.id);
                const step = r.step ? describeStepResult(lastResult[r.step]) : null;
                return (
                  <div key={r.id} className={`flex flex-col gap-3 p-4 sm:flex-row sm:items-start ${on ? "" : "opacity-60"}`}>
                    <div className="min-w-0 flex-1 space-y-1">
                      <p className="text-sm">
                        <span className="text-muted-foreground">Quand :</span> <span className="font-medium">{r.when}</span>
                      </p>
                      <p className="text-sm">
                        <span className="text-muted-foreground">Alors :</span> {r.then}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        Résultat visible dans <Link href={r.href} className="underline hover:text-foreground">{r.where}</Link>
                        {r.kind === "event" && <> · {countOf(r.id)} fois sur 30 jours</>}
                        {step && <> · Dernier passage : <span className={TONE[step.tone]}>{step.text}</span></>}
                      </p>
                      {r.note && <p className="text-xs text-muted-foreground">{r.note}</p>}
                      {r.locked && <p className="text-xs text-muted-foreground">{r.locked}</p>}
                      {recentOf(r.id).length > 0 && (
                        <ul className="mt-1 space-y-0.5 text-xs">
                          {recentOf(r.id).map((x, k) => {
                            const m = (x.metadata ?? {}) as { summary?: string; href?: string | null };
                            return (
                              <li key={k} className="text-muted-foreground">
                                {fmt(x.createdAt)} — {m.href ? <Link href={m.href} className="underline hover:text-foreground">{m.summary}</Link> : m.summary}
                              </li>
                            );
                          })}
                        </ul>
                      )}
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      {r.locked ? <Badge variant="outline">Toujours active</Badge> : <Badge variant="outline" className={on ? "border-emerald-500/40 text-emerald-600" : ""}>{on ? "Active" : "Coupée"}</Badge>}
                      <AutomationSwitch id={r.id} enabled={on} disabled={!canToggle || !!r.locked} label={`${r.when} : ${r.then}`} />
                    </div>
                  </div>
                );
              })}
            </CardContent>
          </Card>
        </section>
      ))}
    </div>
  );
}
