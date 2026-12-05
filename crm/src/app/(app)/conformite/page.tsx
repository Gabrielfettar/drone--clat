import Link from "next/link";
import { AlertTriangle, ArrowRight, Building2, Clock, FileSearch, HardHat, Plane } from "lucide-react";
import { prisma } from "@/lib/db";
import { companyDocs, PANEL_SELECT } from "@/lib/compliance";
import { coverage, docState } from "@/lib/compliance-core";
import { kindLabel, SCOPE_LABELS, type DocScope } from "@/lib/compliance-catalog";
import { Ring, StatePill, fmtDate } from "@/components/compliance/state-pill";
import { Card, CardContent } from "@/components/ui/card";

/** Vue d'ensemble : score de chaque dossier et ce qu'il faut traiter maintenant. */
export default async function CompliancePage() {
  const now = new Date();
  const [company, people, drones, pending, expiringDocs, nextJobs] = await Promise.all([
    companyDocs().catch(() => []),
    prisma.user.findMany({ where: { isActive: true, role: { in: ["FIELD", "OPERATOR"] } }, select: { id: true, name: true, isContractor: true, complianceDocs: { where: { status: { not: "ARCHIVED" } }, select: PANEL_SELECT } }, orderBy: { name: "asc" } }).catch(() => []),
    prisma.drone.findMany({ where: { status: { not: "RETIRED" } }, select: { id: true, name: true, status: true, documents: { where: { status: { not: "ARCHIVED" } }, select: PANEL_SELECT } }, orderBy: { name: "asc" } }).catch(() => []),
    prisma.complianceDocument.count({ where: { status: "PENDING" } }).catch(() => 0),
    prisma.complianceDocument.findMany({ where: { status: "VALID", scope: { not: "CLIENT" }, expiresAt: { not: null, lte: new Date(now.getTime() + 60 * 86_400_000) } }, orderBy: { expiresAt: "asc" }, take: 12, select: { ...PANEL_SELECT, scope: true, userId: true, droneId: true, user: { select: { name: true } }, drone: { select: { name: true } } } }).catch(() => []),
    prisma.intervention.count({ where: { status: { in: ["SCHEDULED", "TO_SCHEDULE"] }, scheduledAt: { gte: now } } }).catch(() => 0),
  ]);

  const c = coverage("COMPANY", company);
  const pc = people.map((p) => ({ p, c: coverage("PERSON", p.complianceDocs, { isContractor: p.isContractor }) }));
  const dc = drones.map((d) => ({ d, c: coverage("DRONE", d.documents) }));
  const all = [c, ...pc.map((x) => x.c), ...dc.map((x) => x.c)];
  const ok = all.reduce((s, x) => s + x.ok, 0), total = all.reduce((s, x) => s + x.total, 0);
  const global = total ? Math.round((ok / total) * 100) : 100;
  const missing = all.reduce((s, x) => s + x.problems.filter((r) => r.state === "missing").length, 0);
  const expired = all.reduce((s, x) => s + x.problems.filter((r) => r.state === "expired").length, 0);

  const Tile = ({ label, value, tone, href }: { label: string; value: number | string; tone: string; href?: string }) => {
    const inner = (<><p className="text-[11px] uppercase tracking-wider text-muted-foreground">{label}</p><p className={`mt-1 font-display text-3xl font-semibold ${tone}`}>{value}</p></>);
    return href ? <Link href={href} className="rounded-xl border border-black/5 bg-card p-4 hover:border-gold-500/30">{inner}</Link> : <div className="rounded-xl border border-black/5 bg-card p-4">{inner}</div>;
  };
  const whoOf = (d: (typeof expiringDocs)[number]) => d.user?.name ?? d.drone?.name ?? SCOPE_LABELS[d.scope as DocScope];
  const hrefOf = (d: (typeof expiringDocs)[number]) => d.userId ? `/conformite/pilotes/${d.userId}` : d.droneId ? `/conformite/drones/${d.droneId}` : "/conformite/entreprise";

  return (
    <div className="space-y-6">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <div className="flex items-center gap-4 rounded-xl bg-navy-900 p-4 text-white lg:col-span-1">
          <Ring percent={global} size={56} light />
          <div><p className="text-[11px] uppercase tracking-wider text-navy-200">Dossiers à jour</p><p className="text-sm">{ok} pièces sur {total}</p></div>
        </div>
        <Tile label="Manquants" value={missing} tone={missing ? "text-zinc-700" : "text-emerald-600"} />
        <Tile label="Expirés" value={expired} tone={expired ? "text-rose-600" : "text-emerald-600"} />
        <Tile label="À vérifier" value={pending} tone={pending ? "text-sky-600" : "text-emerald-600"} href="/conformite/documents?statut=a-verifier" />
        <Tile label="Chantiers à venir" value={nextJobs} tone="text-foreground" href="/interventions" />
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-3 lg:col-span-2">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Dossiers</h2>
          <Link href="/conformite/entreprise" className="flex items-center gap-4 rounded-xl border border-black/5 bg-card p-4 hover:border-gold-500/30">
            <Ring percent={c.percent} /><Building2 className="h-5 w-5 text-muted-foreground" />
            <div className="min-w-0 flex-1"><p className="font-medium">Entreprise</p><p className="truncate text-xs text-muted-foreground">{c.problems.length ? c.problems.map((r) => r.kind.label).slice(0, 3).join(" · ") : "Tout est à jour"}</p></div>
            <ArrowRight className="h-4 w-4 text-muted-foreground" />
          </Link>
          {pc.map(({ p, c }) => (
            <Link key={p.id} href={`/conformite/pilotes/${p.id}`} className="flex items-center gap-4 rounded-xl border border-black/5 bg-card p-4 hover:border-gold-500/30">
              <Ring percent={c.percent} /><HardHat className="h-5 w-5 text-muted-foreground" />
              <div className="min-w-0 flex-1"><p className="font-medium">{p.name}{p.isContractor && <span className="ml-2 text-xs font-normal text-muted-foreground">prestataire</span>}</p><p className="truncate text-xs text-muted-foreground">{c.problems.length ? c.problems.map((r) => r.kind.label).slice(0, 3).join(" · ") : "Tout est à jour"}</p></div>
              <ArrowRight className="h-4 w-4 text-muted-foreground" />
            </Link>
          ))}
          {dc.map(({ d, c }) => (
            <Link key={d.id} href={`/conformite/drones/${d.id}`} className="flex items-center gap-4 rounded-xl border border-black/5 bg-card p-4 hover:border-gold-500/30">
              <Ring percent={c.percent} /><Plane className="h-5 w-5 text-muted-foreground" />
              <div className="min-w-0 flex-1"><p className="font-medium">{d.name}</p><p className="truncate text-xs text-muted-foreground">{c.problems.length ? c.problems.map((r) => r.kind.label).slice(0, 3).join(" · ") : "Tout est à jour"}</p></div>
              <ArrowRight className="h-4 w-4 text-muted-foreground" />
            </Link>
          ))}
          {pc.length === 0 && <p className="rounded-xl border border-dashed border-black/10 p-4 text-sm text-muted-foreground">Aucun pilote : créez les profils dans <Link className="underline" href="/team">Équipes terrain</Link>.</p>}
          {dc.length === 0 && <p className="rounded-xl border border-dashed border-black/10 p-4 text-sm text-muted-foreground">Aucun drone : ajoutez la flotte dans <Link className="underline" href="/conformite/drones">Flotte de drones</Link>.</p>}
        </div>
        <div className="space-y-3">
          <h2 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground"><Clock className="h-3.5 w-3.5" /> Échéances (60 jours)</h2>
          <Card><CardContent className="divide-y divide-black/5 p-0">
            {expiringDocs.length === 0 && <p className="flex items-center gap-2 p-4 text-sm text-muted-foreground"><FileSearch className="h-4 w-4" /> Rien n’expire dans les 60 jours.</p>}
            {expiringDocs.map((d) => (
              <Link key={d.id} href={hrefOf(d)} className="block px-4 py-3 hover:bg-black/[0.02]">
                <p className="flex items-center gap-2 text-sm"><StatePill state={docState(d)} /> <span className="truncate">{d.title || kindLabel(d.kind)}</span></p>
                <p className="mt-0.5 text-xs text-muted-foreground">{whoOf(d)} · {fmtDate(d.expiresAt)}</p>
              </Link>
            ))}
          </CardContent></Card>
          <p className="flex items-start gap-2 rounded-lg bg-amber-500/10 p-3 text-xs text-amber-900"><AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" /> Le CRM crée une tâche 30 jours avant chaque échéance, puis le jour où le document expire. Un chantier dont l’assurance, le brevet du pilote ou la révision du drone n’est plus valable le jour du vol est signalé bloquant.</p>
        </div>
      </div>
    </div>
  );
}
