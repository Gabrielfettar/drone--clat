import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { reviewSettings } from "@/lib/intervention-report";
import { ReviewSettingsForm } from "@/components/settings/review-settings-form";
import type { Role } from "@prisma/client";

export const dynamic = "force-dynamic";
export const metadata = { title: "Avis Google — Drone Éclat" };

export default async function ReviewSettingsPage() {
  const session = await auth();
  if (!session?.user) redirect("/login");
  if (!can(session.user.role as Role, "settings.write")) redirect("/dashboard");
  const { googleReviewUrl } = await reviewSettings();
  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <h1 className="font-display text-2xl font-semibold tracking-tight">Avis Google</h1>
        <p className="mt-1 text-sm text-muted-foreground">Le lien envoyé aux clients après un chantier, dans le rapport d’intervention et les demandes d’avis.</p>
      </div>
      <ReviewSettingsForm initial={googleReviewUrl ?? ""} />
      <div className="rounded-lg border bg-card p-4 text-sm">
        <p className="font-medium">Où trouver ce lien</p>
        <ol className="mt-2 list-decimal space-y-1 pl-5 text-muted-foreground">
          <li>Connectez-vous à Google avec contact@drone-eclat.fr et ouvrez votre fiche d’établissement.</li>
          <li>Cliquez sur « Demander des avis » (ou « Obtenir plus d’avis »).</li>
          <li>Copiez le lien proposé et collez-le ici.</li>
        </ol>
        <p className="mt-2 text-xs text-muted-foreground">Ce bouton n’apparaît qu’une fois la fiche validée par Google.</p>
      </div>
    </div>
  );
}
