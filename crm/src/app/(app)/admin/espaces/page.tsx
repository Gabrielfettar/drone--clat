import Link from "next/link";
import { redirect } from "next/navigation";
import { Briefcase, Building, ClipboardList, HardHat, Shield, UserRound } from "lucide-react";
import { prisma } from "@/lib/db";
import { auth } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { SPACES, spaceFor, type SpaceId } from "@/lib/spaces";
import type { Role } from "@prisma/client";

export const dynamic = "force-dynamic";

const ICONS: Record<SpaceId, React.ComponentType<{ className?: string }>> = { admin: Shield, commercial: Briefcase, secretariat: ClipboardList, pilote: HardHat, client: UserRound };
const HOW: Record<SpaceId, { text: string; href: string }> = {
  admin: { text: "Comptes créés dans Utilisateurs (rôle Admin).", href: "/admin/users" },
  commercial: { text: "Comptes créés dans Utilisateurs (rôle Commercial).", href: "/admin/users" },
  secretariat: { text: "Comptes créés dans Utilisateurs (rôle Secrétariat).", href: "/admin/users" },
  pilote: { text: "Profils créés dans Équipes terrain : chacun reçoit son accès et voit ses chantiers.", href: "/team" },
  client: { text: "Accès créé depuis la fiche du client (carte « Espace client ») : mot de passe généré à lui transmettre.", href: "/leads" },
};

/** Les cinq espaces de l'application, qui y a accès et ce que chacun voit. */
export default async function SpacesPage() {
  const session = await auth();
  if (!can(session?.user?.role as Role | undefined, "user.read")) redirect("/dashboard");
  const counts = await prisma.user.groupBy({ by: ["role", "isActive"], _count: true }).catch(() => []);
  const bySpace = new Map<SpaceId, { active: number; inactive: number }>();
  for (const c of counts) {
    const s = spaceFor(c.role);
    const cur = bySpace.get(s) ?? { active: 0, inactive: 0 };
    if (c.isActive) cur.active += c._count; else cur.inactive += c._count;
    bySpace.set(s, cur);
  }
  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-semibold tracking-tight">Espaces & accès</h1>
        <p className="mt-1 text-sm text-muted-foreground">Une seule application, une seule base : chacun se connecte au même endroit et arrive dans son espace.</p>
      </div>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {(Object.keys(SPACES) as SpaceId[]).map((id) => {
          const s = SPACES[id];
          const Icon = ICONS[id];
          const n = bySpace.get(id) ?? { active: 0, inactive: 0 };
          return (
            <div key={id} className="flex flex-col gap-3 rounded-2xl border border-black/5 bg-card p-5">
              <div className="flex items-center gap-3">
                <div className="rounded-xl bg-navy-900 p-2.5 text-gold-300"><Icon className="h-5 w-5" /></div>
                <div className="flex-1"><p className="font-semibold">{s.label}</p><p className="text-xs text-muted-foreground">{s.who}</p></div>
                <span className="font-display text-2xl font-semibold">{n.active}</span>
              </div>
              <p className="text-sm">{s.sees}</p>
              <p className="mt-auto text-xs text-muted-foreground">{HOW[id].text} {n.inactive ? `${n.inactive} accès désactivé(s).` : ""}</p>
              <Link href={HOW[id].href} className="text-xs text-sky-700 hover:underline">Gérer</Link>
            </div>
          );
        })}
        <div className="flex flex-col gap-2 rounded-2xl border border-dashed border-black/10 p-5 text-sm text-muted-foreground">
          <Building className="h-5 w-5" />
          <p>Tout est relié : une demande du site devient une fiche, un devis signé devient un chantier, le chantier part au pilote, ses documents sont contrôlés à la date du vol, et le client suit tout depuis son espace.</p>
        </div>
      </div>
    </div>
  );
}
