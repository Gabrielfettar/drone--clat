import { auth } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { companyDocs } from "@/lib/compliance";
import { coverage } from "@/lib/compliance-core";
import { kindsFor } from "@/lib/compliance-catalog";
import { CoveragePanel } from "@/components/compliance/coverage-panel";
import { Ring } from "@/components/compliance/state-pill";
import type { Role } from "@prisma/client";

/** Dossier de l'entreprise : Kbis, URSSAF, assurances, exploitant UAS, MANEX… */
export default async function CompanyCompliancePage() {
  const session = await auth();
  const manage = can(session?.user?.role as Role | undefined, "compliance.manage");
  const docs = await companyDocs().catch(() => []);
  const c = coverage("COMPANY", docs);
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-4">
        <Ring percent={c.percent} size={56} />
        <p className="text-sm text-muted-foreground">Les attestations marquées « montrer au client » (assurance, CGV) apparaissent dans chaque espace client ; celles « montrer aux pilotes » sont à portée de main sur le chantier.</p>
      </div>
      <CoveragePanel rows={c.rows} extra={c.extra} kinds={kindsFor("COMPANY")} manage={manage} upload={manage ? { endpoint: "/api/compliance/documents", target: {}, staff: true } : undefined} emptyExtra="Aucun autre document." />
    </div>
  );
}
