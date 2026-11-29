import { redirect } from "next/navigation";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { auth } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { ImportLeadsClient } from "./import-client";
import type { Role } from "@prisma/client";

export const metadata = { title: "Importer des prospects · Drone Éclat CRM" };

export default async function ImportLeadsPage() {
  const session = await auth();
  const role = session?.user?.role as Role | undefined;
  if (!session?.user) redirect("/login");
  if (!can(role, "lead.create")) redirect("/leads");

  return (
    <div className="space-y-6 max-w-5xl">
      <Link
        href="/leads"
        className="inline-flex items-center gap-2 text-xs text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="h-3.5 w-3.5" /> Retour aux leads
      </Link>

      <div>
        <h1 className="font-display text-2xl font-semibold tracking-tight">Importer des leads</h1>
        <p className="text-sm text-muted-foreground">
          Glisse un fichier CSV ou Excel (.xlsx). Mappe tes colonnes, on importe en batch jusqu'à 5 000 leads.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Fichier source</CardTitle>
          <CardDescription>
            Formats acceptés : <code>.csv</code>, <code>.xlsx</code>, <code>.xls</code>. Première ligne =
            entêtes. Les contacts ayant un email déjà présent seront ignorés automatiquement.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ImportLeadsClient />
        </CardContent>
      </Card>
    </div>
  );
}
