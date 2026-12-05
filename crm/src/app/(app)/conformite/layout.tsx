import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { can } from "@/lib/permissions";
import { ComplianceNav } from "@/components/compliance/compliance-nav";
import type { Role } from "@prisma/client";

export const dynamic = "force-dynamic";

/** Conformité : entreprise, pilotes, flotte, documents. */
export default async function ComplianceLayout({ children }: { children: React.ReactNode }) {
  const session = await auth();
  if (!can(session?.user?.role as Role | undefined, "compliance.read")) redirect("/dashboard");
  const pending = await prisma.complianceDocument.count({ where: { status: "PENDING" } }).catch(() => 0);
  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-semibold tracking-tight">Conformité</h1>
        <p className="mt-1 text-sm text-muted-foreground">Assurances, brevets, drones, autorisations : à jour avant chaque vol.</p>
      </div>
      <ComplianceNav pending={pending} />
      {children}
    </div>
  );
}
