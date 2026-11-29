import { redirect } from "next/navigation";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { auth } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { LeadForm } from "./lead-form";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import type { Role } from "@prisma/client";

export default async function NewLeadPage() {
  const session = await auth();
  const role = session?.user?.role as Role | undefined;
  if (!can(role, "lead.create")) redirect("/leads");

  return (
    <div className="space-y-6 max-w-3xl">
      <Link
        href="/leads"
        className="inline-flex items-center gap-2 text-xs text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="h-3.5 w-3.5" /> Retour
      </Link>

      <Card>
        <CardHeader>
          <CardTitle>Nouveau lead</CardTitle>
          <CardDescription>Ajoute une entreprise ou un contact professionnel au CRM</CardDescription>
        </CardHeader>
        <CardContent>
          <LeadForm />
        </CardContent>
      </Card>
    </div>
  );
}
