import Link from "next/link";
import { redirect } from "next/navigation";
import { HardHat, MapPin, Phone, Mail, Building2 } from "lucide-react";
import { prisma } from "@/lib/db";
import { auth } from "@/lib/auth";
import { can, ROLE_LABELS } from "@/lib/permissions";
import { TEAM_SELECT } from "@/lib/team";
import { Card, CardContent } from "@/components/ui/card";
import { TeamMemberDialog } from "@/components/team/team-member-dialog";
import { fromNow } from "@/lib/utils";
import type { Role } from "@prisma/client";

export const dynamic = "force-dynamic";

const fmt = (d: Date) => d.toLocaleString("fr-FR", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Paris" });

/** Équipes terrain : profils créés par l'administrateur, chantiers attribués. */
export default async function TeamPage() {
  const session = await auth();
  if (!can(session?.user?.role as Role | undefined, "team.manage")) redirect("/dashboard");
  const now = new Date();
  const [members, unassigned] = await Promise.all([
    prisma.user.findMany({
      where: { role: { in: ["FIELD", "OPERATOR"] } },
      orderBy: [{ isActive: "desc" }, { name: "asc" }],
      select: {
        ...TEAM_SELECT,
        interventions: { where: { scheduledAt: { gte: new Date(now.getTime() - 12 * 3600_000) }, status: { in: ["SCHEDULED", "IN_PROGRESS"] } }, orderBy: { scheduledAt: "asc" }, take: 3, select: { id: true, title: true, city: true, scheduledAt: true } },
        crewInterventions: { where: { scheduledAt: { gte: new Date(now.getTime() - 12 * 3600_000) }, status: { in: ["SCHEDULED", "IN_PROGRESS"] } }, orderBy: { scheduledAt: "asc" }, take: 3, select: { id: true, title: true, city: true, scheduledAt: true } },
      },
    }).catch(() => []),
    prisma.intervention.count({ where: { pilotId: null, status: { in: ["TO_SCHEDULE", "SCHEDULED"] } } }).catch(() => 0),
  ]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight">Équipes terrain</h1>
          <p className="mt-1 text-sm text-muted-foreground">Pilotes, équipes de nettoyage et prestataires. Chacun se connecte avec son propre accès et retrouve ses chantiers, horaires et adresses.</p>
        </div>
        <TeamMemberDialog />
      </div>

      {unassigned > 0 && (
        <Link href="/interventions" className="block rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-800 hover:bg-amber-500/15">
          {unassigned} chantier{unassigned > 1 ? "s" : ""} sans responsable : ouvre-le{unassigned > 1 ? "s" : ""} pour l’attribuer (le CRM propose la personne la plus proche).
        </Link>
      )}

      {members.length === 0 ? (
        <Card><CardContent className="flex flex-col items-center py-16 text-center">
          <HardHat className="mb-3 h-10 w-10 text-muted-foreground" />
          <p className="font-medium">Aucun profil pour l’instant</p>
          <p className="mt-1 max-w-md text-sm text-muted-foreground">Crée le profil d’un pilote ou d’une équipe : le CRM génère son mot de passe, tu le lui envoies, et il voit ses chantiers sur son téléphone.</p>
        </CardContent></Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {members.map((m) => {
            const next = [...m.interventions, ...m.crewInterventions].sort((a, b) => (a.scheduledAt?.getTime() ?? 0) - (b.scheduledAt?.getTime() ?? 0)).slice(0, 3);
            return (
              <Card key={m.id} className={m.isActive ? "" : "opacity-60"}>
                <CardContent className="space-y-3 p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate font-medium">{m.name ?? "—"} {!m.isActive && <span className="text-xs text-muted-foreground">(désactivé)</span>}</p>
                      <p className="text-xs text-muted-foreground">{[m.title, m.isContractor ? "Prestataire" : "Salarié", ROLE_LABELS[m.role]].filter(Boolean).join(" · ")}</p>
                    </div>
                    <TeamMemberDialog initial={{
                      id: m.id, name: m.name ?? "", email: m.email, role: m.role === "OPERATOR" ? "OPERATOR" : "FIELD", phone: m.phone ?? "", title: m.title ?? "",
                      isContractor: m.isContractor, contractorCompany: m.contractorCompany ?? "", siret: m.siret ?? "", baseCity: m.baseCity ?? "",
                      skills: m.skills, equipment: m.equipment ?? "", fieldNotes: m.fieldNotes ?? "", isActive: m.isActive,
                    }} />
                  </div>
                  <div className="space-y-1 text-xs text-muted-foreground">
                    {m.isContractor && m.contractorCompany && <p className="flex items-center gap-1.5"><Building2 className="h-3 w-3" /> {m.contractorCompany}{m.siret ? ` · SIRET ${m.siret}` : ""}</p>}
                    <p className="flex items-center gap-1.5"><Mail className="h-3 w-3" /> {m.email}</p>
                    {m.phone && <a href={`tel:${m.phone}`} className="flex items-center gap-1.5 text-sky-700 hover:underline"><Phone className="h-3 w-3" /> {m.phone}</a>}
                    {m.baseCity && <p className="flex items-center gap-1.5"><MapPin className="h-3 w-3" /> Part de {m.baseCity}{m.baseLat == null ? " (ville non trouvée)" : ""}</p>}
                    <p>Dernière connexion : {m.lastLoginAt ? fromNow(m.lastLoginAt) : "jamais"}</p>
                  </div>
                  {m.skills.length > 0 && <div className="flex flex-wrap gap-1">{m.skills.map((s) => <span key={s} className="rounded bg-black/[0.04] px-2 py-0.5 text-[10px]">{s}</span>)}</div>}
                  <div className="border-t border-black/5 pt-2">
                    <p className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Prochains chantiers</p>
                    {next.length === 0 ? <p className="text-xs text-muted-foreground">Aucun chantier prévu.</p> : next.map((i) => (
                      <Link key={i.id} href={`/interventions/${i.id}`} className="block truncate text-xs hover:text-gold-600">{i.scheduledAt ? fmt(i.scheduledAt) : "—"} · {i.title}{i.city ? ` (${i.city})` : ""}</Link>
                    ))}
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
