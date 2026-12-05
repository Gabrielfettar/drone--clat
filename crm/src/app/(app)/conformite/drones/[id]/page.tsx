import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { prisma } from "@/lib/db";
import { auth } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { docsWhere } from "@/lib/compliance";
import { coverage } from "@/lib/compliance-core";
import { kindsFor } from "@/lib/compliance-catalog";
import { DRONE_STATUS_META } from "@/lib/drones";
import { CoveragePanel } from "@/components/compliance/coverage-panel";
import { DroneDialog } from "@/components/compliance/drone-dialog";
import { Ring, fmtDate } from "@/components/compliance/state-pill";
import type { Role } from "@prisma/client";

const day = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : "");

export default async function DronePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await auth();
  const manage = can(session?.user?.role as Role | undefined, "compliance.manage");
  const d = await prisma.drone.findUnique({ where: { id } });
  if (!d) notFound();
  const [docs, jobs] = await Promise.all([
    docsWhere({ droneId: id }),
    prisma.intervention.findMany({ where: { droneId: id }, orderBy: { scheduledAt: "desc" }, take: 8, select: { id: true, number: true, title: true, scheduledAt: true, status: true } }),
  ]);
  const c = coverage("DRONE", docs);
  const st = DRONE_STATUS_META[d.status];
  const facts: [string, string | null][] = [
    ["Constructeur / modèle", [d.manufacturer, d.model].filter(Boolean).join(" ") || null], ["N° de série", d.serialNumber], ["Enregistrement", d.registrationNo], ["Signalement / Remote ID", d.remoteIdNo],
    ["Classe", d.classMark], ["Catégorie", d.category], ["Masse max.", d.mtomKg != null ? `${d.mtomKg} kg` : null], ["Heures de vol", `${d.flightHours} h`],
    ["Achat", fmtDate(d.purchasedAt)], ["Dernière révision", fmtDate(d.lastMaintenanceAt)], ["Prochaine révision", fmtDate(d.nextMaintenanceAt)],
  ];
  return (
    <div className="space-y-5">
      <Link href="/conformite/drones" className="inline-flex items-center gap-2 text-xs text-muted-foreground hover:text-foreground"><ArrowLeft className="h-3.5 w-3.5" /> Flotte</Link>
      <div className="flex flex-wrap items-center gap-4">
        <Ring percent={c.percent} size={56} />
        <div className="flex-1"><h2 className="font-display text-xl font-semibold">{d.name}</h2><span className={`rounded px-1.5 py-0.5 text-[10px] ${st.tone}`}>{st.label}</span></div>
        {manage && <DroneDialog initial={{ id: d.id, name: d.name, manufacturer: d.manufacturer ?? "", model: d.model ?? "", serialNumber: d.serialNumber ?? "", registrationNo: d.registrationNo ?? "", remoteIdNo: d.remoteIdNo ?? "", classMark: d.classMark ?? "", category: d.category ?? "", mtomKg: d.mtomKg?.toString() ?? "", flightHours: String(d.flightHours), purchasedAt: day(d.purchasedAt), lastMaintenanceAt: day(d.lastMaintenanceAt), nextMaintenanceAt: day(d.nextMaintenanceAt), status: d.status, notes: d.notes ?? "" }} />}
      </div>
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2"><CoveragePanel rows={c.rows} extra={c.extra} kinds={kindsFor("DRONE")} manage={manage} showClient={false} upload={manage ? { endpoint: "/api/compliance/documents", target: { droneId: id }, staff: true } : undefined} /></div>
        <div className="space-y-4">
          <dl className="divide-y divide-black/5 rounded-xl border border-black/5 bg-card text-sm">
            {facts.map(([k, v]) => <div key={k} className="flex justify-between gap-3 px-4 py-2"><dt className="text-muted-foreground">{k}</dt><dd className="text-right">{v || "—"}</dd></div>)}
          </dl>
          {d.notes && <p className="whitespace-pre-wrap rounded-xl border border-black/5 bg-card p-4 text-sm">{d.notes}</p>}
          <div className="space-y-1.5">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Chantiers</h3>
            {jobs.length === 0 && <p className="text-sm text-muted-foreground">Choisissez ce drone sur la fiche d’un chantier.</p>}
            {jobs.map((j) => <Link key={j.id} href={`/interventions/${j.id}`} className="block text-sm hover:text-gold-600">N° {j.number} · {j.title} <span className="text-xs text-muted-foreground">{fmtDate(j.scheduledAt) ?? "date à fixer"}</span></Link>)}
          </div>
        </div>
      </div>
    </div>
  );
}
