import { z } from "zod";

const opt = (max: number) => z.string().trim().max(max).nullable().optional().transform((v) => (v ? v : v === undefined ? undefined : null));
const date = z.string().trim().max(40).nullable().optional().transform((v) => (v === undefined ? undefined : v ? new Date(v) : null));

export const DRONE_STATUS_META = {
  ACTIVE: { label: "En service", tone: "bg-emerald-500/15 text-emerald-700 ring-1 ring-emerald-500/30" },
  MAINTENANCE: { label: "En révision", tone: "bg-amber-500/15 text-amber-800 ring-1 ring-amber-500/30" },
  GROUNDED: { label: "Immobilisé", tone: "bg-rose-500/15 text-rose-700 ring-1 ring-rose-500/30" },
  RETIRED: { label: "Retiré", tone: "bg-zinc-500/10 text-zinc-500 ring-1 ring-zinc-500/20" },
} as const;

/** Fiche drone saisie dans Conformité → Flotte. */
export const droneInput = z.object({
  name: z.string().trim().min(1, "Nom requis").max(120),
  manufacturer: opt(120), model: opt(120), serialNumber: opt(120), registrationNo: opt(120), remoteIdNo: opt(120),
  classMark: opt(30), category: opt(60), notes: opt(5000),
  mtomKg: z.number().min(0).max(1000).nullable().optional(),
  flightHours: z.number().min(0).max(100000).optional(),
  purchasedAt: date, lastMaintenanceAt: date, nextMaintenanceAt: date,
  status: z.enum(["ACTIVE", "MAINTENANCE", "GROUNDED", "RETIRED"]).optional(),
}).strict();
