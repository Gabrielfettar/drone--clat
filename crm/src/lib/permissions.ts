import type { Role } from "@prisma/client";

/**
 * Permission system for the Drone Éclat CRM.
 * OPERATOR = technicien avec accès au CRM (planning, fiches).
 * FIELD = pilote, équipe terrain ou prestataire : n'a accès qu'à « Mes chantiers »
 * (ses chantiers, horaires, adresses) — voir src/middleware.ts et /mes-chantiers.
 * Granular capabilities mapped to roles.
 */
export const PERMISSIONS = {
  // Leads
  "lead.read.all": ["SUPER_ADMIN", "ADMIN", "OPERATOR", "VIEW_ONLY"],
  "lead.read.assigned": ["SUPER_ADMIN", "ADMIN", "SALES", "OPERATOR", "VIEW_ONLY"],
  "lead.create": ["SUPER_ADMIN", "ADMIN", "SALES", "OPERATOR"],
  "lead.update": ["SUPER_ADMIN", "ADMIN", "SALES", "OPERATOR"],
  "lead.delete": ["SUPER_ADMIN", "ADMIN"],
  "lead.assign": ["SUPER_ADMIN", "ADMIN"],
  "lead.export": ["SUPER_ADMIN", "ADMIN"],

  // Companies
  "company.read": ["SUPER_ADMIN", "ADMIN", "SALES", "OPERATOR", "VIEW_ONLY"],
  "company.write": ["SUPER_ADMIN", "ADMIN", "SALES", "OPERATOR"],
  "company.delete": ["SUPER_ADMIN", "ADMIN"],

  // Deals / Pipeline
  "deal.read": ["SUPER_ADMIN", "ADMIN", "SALES", "OPERATOR", "VIEW_ONLY"],
  "deal.write": ["SUPER_ADMIN", "ADMIN", "SALES"],
  "deal.delete": ["SUPER_ADMIN", "ADMIN"],
  "pipeline.configure": ["SUPER_ADMIN", "ADMIN"],

  // Devis
  "quote.read": ["SUPER_ADMIN", "ADMIN", "SALES", "OPERATOR", "VIEW_ONLY"],
  "quote.write": ["SUPER_ADMIN", "ADMIN", "SALES"],

  // Calls
  "call.log": ["SUPER_ADMIN", "ADMIN", "SALES", "OPERATOR"],
  // Compte Twilio du téléphone intégré : réglable par toute personne qui appelle
  "voice.configure": ["SUPER_ADMIN", "ADMIN", "SALES", "OPERATOR"],
  "call.read": ["SUPER_ADMIN", "ADMIN", "SALES", "OPERATOR", "VIEW_ONLY"],

  // Campaigns
  "campaign.read": ["SUPER_ADMIN", "ADMIN", "SALES", "OPERATOR", "VIEW_ONLY"],
  "campaign.write": ["SUPER_ADMIN", "ADMIN", "OPERATOR"],
  "campaign.delete": ["SUPER_ADMIN", "ADMIN"],

  // Tasks
  "task.read": ["SUPER_ADMIN", "ADMIN", "SALES", "OPERATOR", "VIEW_ONLY"],
  "task.write": ["SUPER_ADMIN", "ADMIN", "SALES", "OPERATOR"],

  // Appointments
  "appointment.read": ["SUPER_ADMIN", "ADMIN", "SALES", "OPERATOR", "VIEW_ONLY"],
  "appointment.read.all": ["SUPER_ADMIN", "ADMIN"],
  "appointment.write": ["SUPER_ADMIN", "ADMIN", "SALES", "OPERATOR"],

  // Analytics & exports
  "analytics.read": ["SUPER_ADMIN", "ADMIN", "SALES", "VIEW_ONLY"],
  "export.run": ["SUPER_ADMIN", "ADMIN"],

  // Users / settings
  "user.read": ["SUPER_ADMIN", "ADMIN"],
  "user.write": ["SUPER_ADMIN", "ADMIN"],
  "user.delete": ["SUPER_ADMIN"],
  "settings.write": ["SUPER_ADMIN", "ADMIN"],
  "automation.read": ["SUPER_ADMIN", "ADMIN", "SALES", "VIEW_ONLY"],
  "intervention.read": ["SUPER_ADMIN", "ADMIN", "SALES", "OPERATOR", "VIEW_ONLY"],
  "intervention.write": ["SUPER_ADMIN", "ADMIN", "SALES", "OPERATOR"],
  "intervention.delete": ["SUPER_ADMIN", "ADMIN"],
  "intervention.self": ["FIELD", "OPERATOR", "SUPER_ADMIN", "ADMIN"],
  "team.manage": ["SUPER_ADMIN", "ADMIN"],
  "audit.read": ["SUPER_ADMIN", "ADMIN"],
} as const satisfies Record<string, Role[]>;

export type Permission = keyof typeof PERMISSIONS;

export function can(role: Role | undefined | null, permission: Permission): boolean {
  if (!role) return false;
  const allowed = PERMISSIONS[permission] as readonly Role[];
  return allowed.includes(role);
}

export function requireRole(role: Role | undefined | null, allowed: Role[]): boolean {
  if (!role) return false;
  return allowed.includes(role);
}

export const ROLE_LABELS: Record<Role, string> = {
  SUPER_ADMIN: "Super Admin",
  ADMIN: "Admin",
  SALES: "Commercial",
  OPERATOR: "Technicien (accès CRM)",
  VIEW_ONLY: "Lecture seule",
  FIELD: "Équipe terrain",
};

export const ROLE_BADGE_CLASS: Record<Role, string> = {
  SUPER_ADMIN: "bg-gold-500/15 text-gold-600 ring-1 ring-gold-500/30",
  ADMIN: "bg-indigo-500/15 text-indigo-700 ring-1 ring-indigo-500/30",
  SALES: "bg-emerald-500/15 text-emerald-700 ring-1 ring-emerald-500/30",
  OPERATOR: "bg-sky-500/15 text-sky-700 ring-1 ring-sky-500/30",
  VIEW_ONLY: "bg-zinc-500/15 text-zinc-300 ring-1 ring-zinc-500/30",
  FIELD: "bg-amber-500/15 text-amber-700 ring-1 ring-amber-500/30",
};

/** Rôles qui travaillent sur le terrain et peuvent recevoir des chantiers. */
export const FIELD_ROLES: Role[] = ["FIELD", "OPERATOR"];
