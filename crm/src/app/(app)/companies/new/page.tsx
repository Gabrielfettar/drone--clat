import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { auth } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { CompanyForm } from "./company-form";
import type { Role } from "@prisma/client";

export default async function NewCompanyPage() {
  const session = await auth();
  const role = session?.user?.role as Role | undefined;
  if (!can(role, "company.write")) redirect("/companies");

  return (
    <div className="space-y-6 max-w-3xl">
      <Link href="/companies" className="inline-flex items-center gap-2 text-xs text-muted-foreground hover:text-foreground">
        <ArrowLeft className="h-3.5 w-3.5" /> Retour
      </Link>
      <Card>
        <CardHeader>
          <CardTitle>Nouvel établissement</CardTitle>
        </CardHeader>
        <CardContent>
          <CompanyForm />
        </CardContent>
      </Card>
    </div>
  );
}
