import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { costSettings, googleSolarConfigured } from "@/lib/roof-estimate";
import { pricingGrid } from "@/lib/deal-value";
import { CostSettingsForm } from "@/components/settings/cost-settings-form";
import type { Role } from "@prisma/client";

export const dynamic = "force-dynamic";
export const metadata = { title: "Coûts de revient — Drone Éclat" };

export default async function CostSettingsPage() {
  const session = await auth();
  if (!session?.user) redirect("/login");
  const role = session.user.role as Role;
  if (!can(role, "quote.write")) redirect("/dashboard");
  const grid = pricingGrid();
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="font-display text-2xl font-semibold tracking-tight">Coûts de revient</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Les tarifs qui servent à calculer le coût de chaque chantier, sur la fiche du prospect. Usage interne : le client ne voit jamais ces chiffres.
          Un champ vide reste « à renseigner » sur les fiches, sans fausser le total.
        </p>
      </div>
      <CostSettingsForm initial={await costSettings()} canEdit={can(role, "settings.write")}
        grid={{ small: grid.smallRate, large: grid.largeRate, from: grid.largeFromM2, minimum: grid.minimum }}
        googleEnabled={googleSolarConfigured()} />
    </div>
  );
}
