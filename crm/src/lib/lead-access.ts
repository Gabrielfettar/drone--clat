import { ClientType, LeadStatus, type Prisma, type Role } from "@prisma/client";
import { can } from "@/lib/permissions";

/**
 * Cloisonnement des fiches prospects, identique à celui de la liste (api/leads) :
 * un commercial (SALES) ne voit et ne modifie que ses propres fiches, les autres rôles
 * autorisés voient tout. Renvoie null si le rôle n'a aucun accès aux prospects.
 */
export function leadScope(role: Role | undefined | null, userId: string): Prisma.LeadWhereInput | null {
  if (!can(role, "lead.read.assigned")) return null;
  return role === "SALES" ? { ownerId: userId } : {};
}

/** Champs d'une fiche qu'un utilisateur peut modifier par l'API (liste blanche). */
const TEXT = [
  "firstName", "lastName", "title", "email", "phone", "specialty", "hospital", "siren", "siret", "streetAddress",
  "companyName", "legalForm", "industry", "naf", "postalCode", "employeeRange", "linkedinUrl", "website", "jobTitle",
  "city", "region", "country", "building", "material", "height", "condition", "access", "photosUrl", "notes",
] as const;
const INT = ["staffCount", "surfaceM2", "distanceKm", "score", "responsivenessScore"] as const;
const FLOAT = ["latitude", "longitude"] as const;
const DATE = ["lastContactAt", "nextFollowUpAt"] as const;
const LIST = ["services", "tags"] as const;
const CLIENT_TYPES: readonly string[] = Object.values(ClientType);
const STATUSES: readonly string[] = Object.values(LeadStatus);

export function pickLeadUpdate(
  body: Record<string, unknown>,
  opts: { canAssign: boolean },
): { data: Record<string, unknown>; error?: string } {
  const data: Record<string, unknown> = {};
  for (const k of TEXT) {
    if (!(k in body)) continue;
    const v = body[k];
    if (v === null || v === "") { if (k === "firstName" || k === "lastName") return { data, error: `${k} requis` }; data[k] = null; }
    else if (typeof v === "string") data[k] = v.slice(0, k === "notes" ? 20_000 : 500);
    else return { data, error: `Champ ${k} invalide` };
  }
  for (const k of INT) {
    if (!(k in body)) continue;
    const v = body[k];
    if (v === null || v === "") { if (k !== "score" && k !== "responsivenessScore") data[k] = null; continue; }
    const n = Number(v);
    if (!Number.isFinite(n)) return { data, error: `Champ ${k} invalide` };
    data[k] = k === "score" || k === "responsivenessScore" ? Math.min(100, Math.max(0, Math.round(n))) : Math.max(0, Math.round(n));
  }
  for (const k of FLOAT) {
    if (!(k in body)) continue;
    const v = body[k];
    if (v === null || v === "") { data[k] = null; continue; }
    const n = Number(v);
    if (!Number.isFinite(n)) return { data, error: `Champ ${k} invalide` };
    data[k] = n;
  }
  for (const k of DATE) {
    if (!(k in body)) continue;
    const v = body[k];
    if (v === null || v === "") { data[k] = null; continue; }
    const d = new Date(String(v));
    if (Number.isNaN(d.getTime())) return { data, error: `Date ${k} invalide` };
    data[k] = d;
  }
  for (const k of LIST) {
    if (!(k in body)) continue;
    const v = body[k];
    if (!Array.isArray(v) || v.some((x) => typeof x !== "string")) return { data, error: `Liste ${k} invalide` };
    data[k] = (v as string[]).slice(0, 50).map((x) => x.slice(0, 120));
  }
  if ("status" in body) {
    if (typeof body.status !== "string" || !STATUSES.includes(body.status)) return { data, error: "Statut invalide" };
    data.status = body.status;
  }
  if ("clientType" in body) {
    if (typeof body.clientType !== "string" || !CLIENT_TYPES.includes(body.clientType)) return { data, error: "Type de client invalide" };
    data.clientType = body.clientType;
  }
  if ("companyId" in body) {
    if (body.companyId !== null && typeof body.companyId !== "string") return { data, error: "Entreprise invalide" };
    data.companyId = body.companyId;
  }
  // Réattribuer une fiche est réservé aux rôles qui ont « lead.assign ».
  if ("ownerId" in body) {
    if (!opts.canAssign) return { data, error: "Réattribution réservée aux administrateurs" };
    if (body.ownerId !== null && typeof body.ownerId !== "string") return { data, error: "Responsable invalide" };
    data.ownerId = body.ownerId;
  }
  return { data };
}
