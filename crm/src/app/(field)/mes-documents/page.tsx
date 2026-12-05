import { prisma } from "@/lib/db";
import { auth } from "@/lib/auth";
import { docsWhere } from "@/lib/compliance";
import { coverage } from "@/lib/compliance-core";
import { kindsFor } from "@/lib/compliance-catalog";
import { CoveragePanel } from "@/components/compliance/coverage-panel";
import { Ring, fmtDate } from "@/components/compliance/state-pill";

export const dynamic = "force-dynamic";

/** Espace pilote : ses pièces (brevets, Certibiocide, URSSAF…) et les attestations de l'entreprise. */
export default async function MyDocumentsPage() {
  const session = await auth();
  const me = session!.user.id;
  const [person, docs, shared] = await Promise.all([
    prisma.user.findUnique({ where: { id: me }, select: { name: true, isContractor: true } }),
    docsWhere({ userId: me }),
    prisma.complianceDocument.findMany({ where: { status: "VALID", visibleToTeam: true, fileName: { not: null }, scope: { in: ["COMPANY", "DRONE"] } }, orderBy: [{ scope: "asc" }, { title: "asc" }], take: 60, select: { id: true, title: true, expiresAt: true, drone: { select: { name: true } } } }).catch(() => []),
  ]);
  const c = coverage("PERSON", docs, { isContractor: person?.isContractor });
  const selfKinds = kindsFor("PERSON").filter((k) => k.selfUpload);
  return (
    <div className="space-y-6">
      <div className="flex items-center gap-4">
        <Ring percent={c.percent} size={56} />
        <div>
          <h1 className="font-display text-xl font-semibold">Mes documents</h1>
          <p className="text-sm text-muted-foreground">{c.problems.length ? `${c.problems.length} pièce${c.problems.length > 1 ? "s" : ""} à fournir ou renouveler. Une photo nette suffit.` : "Votre dossier est complet."}</p>
        </div>
      </div>
      {/* Le pilote dépose les pièces qu'il détient ; le contrat est déposé par le bureau */}
      <CoveragePanel rows={c.rows} extra={c.extra} kinds={selfKinds} manage={false} showClient={false}
        upload={{ endpoint: "/api/my/documents", target: {}, staff: false }} />
      <section className="space-y-2">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Attestations de l’entreprise et des drones</h2>
        <div className="divide-y divide-black/5 rounded-xl border border-black/5 bg-card">
          {shared.length === 0 && <p className="p-4 text-sm text-muted-foreground">Le bureau n’a encore rien partagé.</p>}
          {shared.map((d) => (
            <a key={d.id} href={`/api/documents/${d.id}/file`} target="_blank" rel="noreferrer" className="flex items-center justify-between gap-3 px-4 py-3 text-sm hover:bg-black/[0.02]">
              <span className="min-w-0"><span className="block break-words text-sky-700">{d.title}</span>{d.drone && <span className="text-xs text-muted-foreground">{d.drone.name}</span>}</span>
              {d.expiresAt && <span className="shrink-0 text-xs text-muted-foreground">jusqu’au {fmtDate(d.expiresAt)}</span>}
            </a>
          ))}
        </div>
      </section>
    </div>
  );
}
