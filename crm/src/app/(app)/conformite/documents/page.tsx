import Link from "next/link";
import { prisma } from "@/lib/db";
import { auth } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { PANEL_SELECT } from "@/lib/compliance";
import { docState } from "@/lib/compliance-core";
import { kindLabel, SCOPE_LABELS, type DocScope } from "@/lib/compliance-catalog";
import { DocLine } from "@/components/compliance/coverage-panel";
import type { Prisma, Role } from "@prisma/client";

const FILTERS = [
  { id: "a-verifier", label: "À vérifier", where: { status: "PENDING" } },
  { id: "expires", label: "Expirés", where: { status: "VALID", expiresAt: { lt: new Date() } } },
  { id: "tous", label: "Tous", where: { status: { not: "ARCHIVED" } } },
  { id: "archives", label: "Archivés", where: { status: "ARCHIVED" } },
] as const;
const SCOPES: DocScope[] = ["COMPANY", "PERSON", "DRONE", "CLIENT", "INTERVENTION"];

/** Tous les documents, à filtrer : ce qui attend une vérification remonte en premier. */
export default async function AllDocumentsPage({ searchParams }: { searchParams: Promise<{ statut?: string; cible?: string }> }) {
  const sp = await searchParams;
  const session = await auth();
  const manage = can(session?.user?.role as Role | undefined, "compliance.manage");
  const filter = FILTERS.find((f) => f.id === sp.statut) ?? FILTERS[2];
  const scope = SCOPES.find((s) => s === sp.cible);
  const where = { ...(filter.where as Prisma.ComplianceDocumentWhereInput), ...(filter.id === "expires" ? { expiresAt: { lt: new Date() } } : {}), ...(scope ? { scope } : {}) };
  const docs = await prisma.complianceDocument.findMany({
    where, orderBy: [{ status: "asc" }, { createdAt: "desc" }], take: 300,
    select: { ...PANEL_SELECT, scope: true, user: { select: { id: true, name: true } }, drone: { select: { id: true, name: true } }, lead: { select: { id: true, firstName: true, lastName: true } }, intervention: { select: { id: true, number: true } } },
  }).catch(() => []);
  const link = (q: Record<string, string | undefined>) => `/conformite/documents?${new URLSearchParams(Object.entries({ statut: filter.id, cible: scope, ...q }).filter(([, v]) => v) as [string, string][]).toString()}`;
  const owner = (d: (typeof docs)[number]) =>
    d.user ? { label: d.user.name ?? "Pilote", href: `/conformite/pilotes/${d.user.id}` }
    : d.drone ? { label: d.drone.name, href: `/conformite/drones/${d.drone.id}` }
    : d.lead ? { label: `${d.lead.firstName} ${d.lead.lastName}`, href: `/leads/${d.lead.id}` }
    : d.intervention ? { label: `Chantier n° ${d.intervention.number}`, href: `/interventions/${d.intervention.id}` }
    : { label: "Entreprise", href: "/conformite/entreprise" };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        {FILTERS.map((f) => <Link key={f.id} href={link({ statut: f.id })} className={`rounded-full px-3 py-1 text-xs ${f.id === filter.id ? "bg-navy-900 text-white" : "bg-black/[0.04] text-muted-foreground hover:text-foreground"}`}>{f.label}</Link>)}
        <span className="mx-1 w-px bg-black/10" />
        <Link href={link({ cible: undefined })} className={`rounded-full px-3 py-1 text-xs ${!scope ? "bg-gold-500/15 text-gold-700" : "bg-black/[0.04] text-muted-foreground"}`}>Toutes cibles</Link>
        {SCOPES.map((s) => <Link key={s} href={link({ cible: s })} className={`rounded-full px-3 py-1 text-xs ${scope === s ? "bg-gold-500/15 text-gold-700" : "bg-black/[0.04] text-muted-foreground"}`}>{SCOPE_LABELS[s]}</Link>)}
      </div>
      <div className="overflow-hidden rounded-xl border border-black/5 bg-card">
        {docs.length === 0 && <p className="p-6 text-center text-sm text-muted-foreground">Aucun document dans ce filtre.</p>}
        <div className="divide-y divide-black/5">
          {docs.map((d) => {
            const o = owner(d);
            return (
              <div key={d.id}>
                <Link href={o.href} className="block px-4 pt-2 text-[11px] uppercase tracking-wider text-muted-foreground hover:text-foreground">{o.label}</Link>
                <DocLine doc={d} label={d.title || kindLabel(d.kind)} state={docState(d)} manage={manage} showClient={d.scope === "CLIENT" || d.scope === "COMPANY" || d.scope === "INTERVENTION"} />
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
