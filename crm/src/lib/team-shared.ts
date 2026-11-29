import type { Role } from "@prisma/client";

/** Partagé client / serveur (pas d'accès à la base ici). */
export type Assignable = {
  id: string; name: string | null; role: Role; isContractor: boolean; contractorCompany: string | null;
  baseCity: string | null; skills: string[]; distanceKm: number | null; busy: boolean;
};

/** Libellé court d'une personne dans une liste de choix. */
export function assignableLabel(p: Assignable) {
  const who = p.isContractor && p.contractorCompany ? `${p.name ?? "—"} (${p.contractorCompany})` : (p.name ?? "—");
  const extra = [p.distanceKm != null ? `${p.distanceKm} km` : p.baseCity, p.busy ? "déjà pris ce jour-là" : null].filter(Boolean).join(" · ");
  return extra ? `${who} — ${extra}` : who;
}

