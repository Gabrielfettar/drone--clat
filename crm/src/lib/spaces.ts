/**
 * Espaces de l'application Drone Éclat, un par rôle (pur, utilisable dans le middleware edge).
 * - Admin : tout, plus les réglages, utilisateurs et la conformité.
 * - Commercial : prospects, devis, pipeline (ses fiches).
 * - Secrétariat : bureau du jour, planning, documents, comptes clients.
 * - Pilote / prestataire : ses chantiers et ses documents (téléphone).
 * - Client : ses chantiers, devis, documents et messages.
 */
export type RoleName = "SUPER_ADMIN" | "ADMIN" | "SALES" | "OPERATOR" | "VIEW_ONLY" | "FIELD" | "SECRETARY" | "CLIENT";
export type SpaceId = "admin" | "commercial" | "secretariat" | "pilote" | "client";

export const SPACES: Record<SpaceId, { label: string; home: string; who: string; sees: string }> = {
  admin: { label: "Administration", home: "/dashboard", who: "Direction", sees: "Tout le CRM, les réglages, les utilisateurs, la conformité de l'entreprise et le journal." },
  commercial: { label: "Espace commercial", home: "/dashboard", who: "Commerciaux", sees: "Ses prospects et clients, devis, pipeline, appels, mails et campagnes." },
  secretariat: { label: "Secrétariat", home: "/secretariat", who: "Secrétariat", sees: "Bureau du jour, planning des chantiers, devis à relancer, documents à vérifier, comptes clients." },
  pilote: { label: "Espace pilote", home: "/mes-chantiers", who: "Pilotes, équipes et prestataires", sees: "Ses chantiers (date, adresse, process), ses documents et les attestations à présenter." },
  client: { label: "Espace client", home: "/espace-client", who: "Clients", sees: "Ses chantiers et leur avancement, ses devis, ses documents et un fil de messages avec l'équipe." },
};

export function spaceFor(role: RoleName | string | undefined | null): SpaceId {
  switch (role) {
    case "CLIENT": return "client";
    case "FIELD": return "pilote";
    case "SECRETARY": return "secretariat";
    case "SALES": return "commercial";
    case "OPERATOR": return "commercial";
    default: return "admin";
  }
}

export function homeFor(role: RoleName | string | undefined | null): string {
  if (role === "OPERATOR") return "/dashboard";
  return SPACES[spaceFor(role)].home;
}

/** Chemins communs à tous les comptes connectés (téléchargement contrôlé document par document). */
const SHARED = ["/api/documents", "/logout"];
const RESTRICTED: Partial<Record<RoleName, string[]>> = {
  FIELD: ["/mes-chantiers", "/mes-documents", "/process-intervention", "/api/my"],
  CLIENT: ["/espace-client", "/api/client"],
};

const under = (path: string, base: string) => path === base || path.startsWith(`${base}/`);

/** Les rôles FIELD et CLIENT sont cantonnés à leur espace ; les autres passent (chaque page vérifie ses droits). */
export function allowedPath(role: RoleName | string | undefined | null, path: string): boolean {
  const list = RESTRICTED[role as RoleName];
  if (!list) return true;
  return [...list, ...SHARED].some((b) => under(path, b));
}
