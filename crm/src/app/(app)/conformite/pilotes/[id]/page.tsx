import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Mail, Phone } from "lucide-react";
import { prisma } from "@/lib/db";
import { auth } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { docsWhere, readinessOf } from "@/lib/compliance";
import { coverage } from "@/lib/compliance-core";
import { kindsFor } from "@/lib/compliance-catalog";
import { CoveragePanel } from "@/components/compliance/coverage-panel";
import { Ring } from "@/components/compliance/state-pill";
import type { Role } from "@prisma/client";

/** Dossier d'un pilote ou prestataire, et ses prochains chantiers contrôlés. */
export default async function PilotCompliancePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await auth();
  const manage = can(session?.user?.role as Role | undefined, "compliance.manage");
  const person = await prisma.user.findFirst({ where: { id, role: { in: ["FIELD", "OPERATOR"] } }, select: { id: true, name: true, email: true, phone: true, title: true, isContractor: true, contractorCompany: true, siret: true } });
  if (!person) notFound();
  const [docs, upcoming] = await Promise.all([
    docsWhere({ userId: id }),
    prisma.intervention.findMany({ where: { pilotId: id, status: { in: ["SCHEDULED", "TO_SCHEDULE", "WEATHER_HOLD"] } }, orderBy: { scheduledAt: "asc" }, take: 5, select: { id: true, number: true, title: true, scheduledAt: true, pilotId: true, droneId: true } }),
  ]);
  const c = coverage("PERSON", docs, { isContractor: person.isContractor });
  const checks = await Promise.all(upcoming.map(async (i) => ({ i, r: await readinessOf(i) })));
  return (
    <div className="space-y-5">
      <Link href="/conformite/pilotes" className="inline-flex items-center gap-2 text-xs text-muted-foreground hover:text-foreground"><ArrowLeft className="h-3.5 w-3.5" /> Tous les pilotes</Link>
      <div className="flex flex-wrap items-center gap-4">
        <Ring percent={c.percent} size={56} />
        <div className="min-w-0 flex-1">
          <h2 className="font-display text-xl font-semibold">{person.name}</h2>
          <p className="text-sm text-muted-foreground">{[person.title, person.isContractor ? `Prestataire${person.contractorCompany ? ` · ${person.contractorCompany}` : ""}${person.siret ? ` · SIRET ${person.siret}` : ""}` : "Salarié"].filter(Boolean).join(" · ")}</p>
        </div>
        <div className="flex gap-3 text-sm">
          {person.phone && <a href={`tel:${person.phone}`} className="inline-flex items-center gap-1 text-sky-700"><Phone className="h-3.5 w-3.5" /> {person.phone}</a>}
          <a href={`mailto:${person.email}`} className="inline-flex items-center gap-1 text-sky-700"><Mail className="h-3.5 w-3.5" /> E-mail</a>
        </div>
      </div>
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <CoveragePanel rows={c.rows} extra={c.extra} kinds={kindsFor("PERSON")} manage={manage} showClient={false} upload={manage ? { endpoint: "/api/compliance/documents", target: { userId: id }, staff: true } : undefined} />
        </div>
        <div className="space-y-2">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Prochains chantiers</h3>
          {checks.length === 0 && <p className="text-sm text-muted-foreground">Aucun chantier prévu.</p>}
          {checks.map(({ i, r }) => (
            <Link key={i.id} href={`/interventions/${i.id}`} className={`block rounded-lg border p-3 text-sm hover:bg-black/[0.02] ${r.ready ? "border-emerald-500/30" : "border-rose-500/40"}`}>
              <p className="font-medium">N° {i.number} · {i.title}</p>
              <p className="text-xs text-muted-foreground">{i.scheduledAt ? i.scheduledAt.toLocaleDateString("fr-FR", { timeZone: "Europe/Paris", day: "numeric", month: "long" }) : "Date à fixer"} · {r.ready ? "en règle" : `${r.issues.filter((x) => x.level === "block").length} blocage(s)`}</p>
            </Link>
          ))}
          <p className="pt-2 text-xs text-muted-foreground">Le pilote peut aussi déposer ses documents lui-même depuis son espace (onglet « Mes documents ») : ils arrivent ici « à vérifier ».</p>
        </div>
      </div>
    </div>
  );
}
