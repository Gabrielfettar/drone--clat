import Link from "next/link";
import { CalendarClock, CloudRain, Plane, Receipt, Wrench } from "lucide-react";
import { prisma } from "@/lib/db";
import { auth } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { KpiCard } from "@/components/dashboard/kpi-card";
import { INTERVENTION_STATUS_META } from "@/lib/constants";
import { formatCurrency } from "@/lib/utils";
import type { Role } from "@prisma/client";

export const dynamic = "force-dynamic";

const fmtDay = (d: Date) => d.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", timeZone: "Europe/Paris" });
const fmtTime = (d: Date) => d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Paris" });

export default async function InterventionsPage() {
  const session = await auth();
  const role = session?.user?.role as Role | undefined;
  if (!can(role, "intervention.read")) return <p className="text-sm text-muted-foreground">Accès refusé.</p>;

  let items: Awaited<ReturnType<typeof load>> = [];
  try { items = await load(); } catch { items = []; }

  const now = new Date();
  const upcoming = items.filter((i) => i.scheduledAt && ["SCHEDULED", "IN_PROGRESS"].includes(i.status) && i.scheduledAt >= new Date(now.getTime() - 12 * 3600_000));
  const toSchedule = items.filter((i) => i.status === "TO_SCHEDULE" || i.status === "WEATHER_HOLD" || (i.status === "SCHEDULED" && !i.scheduledAt));
  const toInvoice = items.filter((i) => i.status === "DONE");
  const unpaid = items.filter((i) => i.status === "INVOICED");
  const recent = items.filter((i) => ["DONE", "INVOICED", "PAID"].includes(i.status)).sort((a, b) => (b.doneAt?.getTime() ?? 0) - (a.doneAt?.getTime() ?? 0)).slice(0, 15);

  const byDay = new Map<string, typeof upcoming>();
  for (const i of upcoming) {
    const key = fmtDay(i.scheduledAt!);
    byDay.set(key, [...(byDay.get(key) ?? []), i]);
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-semibold tracking-tight">Chantiers</h1>
        <p className="mt-1 text-sm text-muted-foreground">Planning des interventions drone, de la signature au paiement. Un chantier se crée depuis la fiche du prospect.</p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard label="Planifiés à venir" value={upcoming.length} icon={CalendarClock} />
        <KpiCard label="À planifier / reportés" value={toSchedule.length} icon={CloudRain} />
        <KpiCard label="À facturer" value={toInvoice.length} icon={Receipt} />
        <KpiCard label="Factures en attente" value={formatCurrency(unpaid.reduce((s, i) => s + (i.amountHt ?? 0), 0))} icon={Wrench} />
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader><CardTitle className="text-sm">Planning</CardTitle></CardHeader>
          <CardContent className="space-y-5">
            {byDay.size === 0 && <p className="text-sm text-muted-foreground">Aucun chantier planifié.</p>}
            {[...byDay.entries()].map(([day, list]) => (
              <div key={day}>
                <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">{day}</p>
                <div className="space-y-2">{list.map((i) => <Row key={i.id} i={i} time={fmtTime(i.scheduledAt!)} />)}</div>
              </div>
            ))}
          </CardContent>
        </Card>
        <div className="space-y-6">
          <Card>
            <CardHeader><CardTitle className="text-sm">À planifier</CardTitle></CardHeader>
            <CardContent className="space-y-2">
              {toSchedule.length === 0 ? <p className="text-sm text-muted-foreground">Rien en attente.</p> : toSchedule.map((i) => <Row key={i.id} i={i} />)}
            </CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle className="text-sm">À facturer / à encaisser</CardTitle></CardHeader>
            <CardContent className="space-y-2">
              {[...toInvoice, ...unpaid].length === 0 ? <p className="text-sm text-muted-foreground">Rien en attente.</p> : [...toInvoice, ...unpaid].map((i) => <Row key={i.id} i={i} />)}
            </CardContent>
          </Card>
        </div>
      </div>

      <Card>
        <CardHeader><CardTitle className="text-sm">Derniers chantiers réalisés</CardTitle></CardHeader>
        <CardContent className="space-y-2">
          {recent.length === 0 ? <p className="text-sm text-muted-foreground">Aucun chantier réalisé pour l’instant.</p> : recent.map((i) => <Row key={i.id} i={i} />)}
        </CardContent>
      </Card>
    </div>
  );
}

function load() {
  return prisma.intervention.findMany({
    where: { status: { not: "CANCELED" } },
    orderBy: [{ scheduledAt: "asc" }, { createdAt: "desc" }],
    take: 300,
    include: { lead: { select: { id: true, firstName: true, lastName: true } }, pilot: { select: { name: true } }, crew: { select: { name: true } } },
  });
}

type Item = Awaited<ReturnType<typeof load>>[number];

function Row({ i, time }: { i: Item; time?: string }) {
  const meta = INTERVENTION_STATUS_META[i.status];
  return (
    <Link href={`/interventions/${i.id}`} className="flex items-center gap-3 rounded-lg border border-black/5 bg-black/[0.02] p-3 hover:bg-black/[0.04]">
      <Plane className="h-4 w-4 shrink-0 text-gold-600" />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">{time ? `${time} · ` : ""}{i.title}</p>
        <p className="truncate text-[11px] text-muted-foreground">
          {[i.city, i.surfaceM2 ? `${i.surfaceM2} m²` : null, i.pilot?.name ? `${i.pilot.name}${i.crew.length ? ` +${i.crew.length}` : ""}` : (i.status === "SCHEDULED" ? "⚠ à attribuer" : null), i.lead ? `${i.lead.firstName} ${i.lead.lastName}` : null].filter(Boolean).join(" · ")}
        </p>
      </div>
      {i.amountHt ? <span className="text-xs font-semibold text-gold-600">{formatCurrency(i.amountHt)}</span> : null}
      <span className={`shrink-0 rounded px-2 py-0.5 text-[10px] ${meta.color}`}>{meta.label}</span>
    </Link>
  );
}
