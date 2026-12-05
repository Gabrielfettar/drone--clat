import { z } from "zod";
import { prisma } from "@/lib/db";
import { haversineKm } from "@/lib/geo";
import type { Prisma } from "@prisma/client";
import type { Assignable } from "@/lib/team-shared";

/**
 * Équipes terrain : pilotes de drone, équipes de nettoyage, prestataires.
 * Profils créés par un administrateur (/team). Un profil « Équipe terrain » (rôle FIELD)
 * ne voit que ses chantiers (/mes-chantiers) ; un « Technicien » (OPERATOR) garde l'accès au CRM.
 */

const opt = (max: number) => z.string().trim().max(max).optional().nullable();

export const teamMemberInput = z.object({
  name: z.string().trim().min(2, "Nom requis").max(120),
  email: z.string().trim().toLowerCase().email("Email invalide").max(200),
  password: z.string().min(12, "Mot de passe : 12 caractères minimum").max(200).optional(),
  role: z.enum(["FIELD", "OPERATOR"]).default("FIELD"),
  phone: opt(40),
  title: opt(120),
  isContractor: z.boolean().default(false),
  contractorCompany: opt(200),
  siret: opt(20),
  baseCity: opt(120),
  skills: z.array(z.string().max(80)).max(20).default([]),
  equipment: opt(5000),
  fieldNotes: opt(5000),
  isActive: z.boolean().optional(),
}).strict();
export type TeamMemberInput = z.infer<typeof teamMemberInput>;

/** Données Prisma d'un profil (chaînes vides → null). */
export function teamMemberData(b: Partial<TeamMemberInput>) {
  const data: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(b)) {
    if (k === "password") continue;
    data[k] = typeof v === "string" ? v.trim() || null : v;
  }
  return data;
}

export const TEAM_SELECT = {
  id: true, name: true, email: true, role: true, phone: true, title: true, isActive: true, lastLoginAt: true,
  isContractor: true, contractorCompany: true, siret: true, baseCity: true, baseLat: true, baseLng: true,
  skills: true, equipment: true, fieldNotes: true,
} satisfies Prisma.UserSelect;

/**
 * Personnes à qui confier un chantier, les plus pertinentes d'abord : équipes terrain, puis
 * prestation maîtrisée, puis distance entre leur ville de départ et le chantier. `busy` signale
 * un autre chantier le même jour.
 */
export async function assignablePeople(opts: { target?: { lat: number; lng: number } | null; services?: string[]; day?: Date | null; excludeInterventionId?: string } = {}) {
  const users = await prisma.user.findMany({
    where: { isActive: true, role: { notIn: ["VIEW_ONLY", "CLIENT"] } },
    select: { id: true, name: true, role: true, isContractor: true, contractorCompany: true, baseCity: true, baseLat: true, baseLng: true, skills: true },
  });
  let busyIds = new Set<string>();
  if (opts.day) {
    const start = new Date(opts.day); start.setHours(0, 0, 0, 0);
    const end = new Date(start.getTime() + 86_400_000);
    const sameDay = await prisma.intervention.findMany({
      where: { scheduledAt: { gte: start, lt: end }, status: { notIn: ["CANCELED", "WEATHER_HOLD"] }, ...(opts.excludeInterventionId ? { id: { not: opts.excludeInterventionId } } : {}) },
      select: { pilotId: true, crew: { select: { id: true } } },
    });
    busyIds = new Set(sameDay.flatMap((i) => [i.pilotId, ...i.crew.map((c) => c.id)]).filter((x): x is string => Boolean(x)));
  }
  const wanted = opts.services ?? [];
  const people: (Assignable & { score: number })[] = users.map((u) => {
    const distanceKm = opts.target && u.baseLat != null && u.baseLng != null ? Math.round(haversineKm(opts.target, { lat: u.baseLat, lng: u.baseLng })) : null;
    const field = u.role === "FIELD" || u.role === "OPERATOR";
    const skillMatch = wanted.length ? wanted.every((s) => u.skills.includes(s)) : true;
    const score = (field ? 0 : 10_000) + (skillMatch ? 0 : 5_000) + (busyIds.has(u.id) ? 2_000 : 0) + (distanceKm ?? 1_000);
    return { id: u.id, name: u.name, role: u.role, isContractor: u.isContractor, contractorCompany: u.contractorCompany, baseCity: u.baseCity, skills: u.skills, distanceKm, busy: busyIds.has(u.id), score };
  });
  return people.sort((a, b) => a.score - b.score || (a.name ?? "").localeCompare(b.name ?? "")).map(({ score: _s, ...p }) => p);
}

/** Condition Prisma : chantiers confiés à cette personne (responsable ou équipier). */
export const assignedTo = (userId: string): Prisma.InterventionWhereInput => ({ OR: [{ pilotId: userId }, { crew: { some: { id: userId } } }] });
