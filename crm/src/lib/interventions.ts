import { z } from "zod";
import { prisma } from "@/lib/db";
import { getCalendarClientForUser } from "@/lib/google";
import { advanceDealForLead } from "@/lib/deal-sync";
import type { Intervention } from "@prisma/client";

export const STATUSES = ["TO_SCHEDULE", "SCHEDULED", "WEATHER_HOLD", "IN_PROGRESS", "DONE", "INVOICED", "PAID", "CANCELED"] as const;

const text = z.string().trim().max(2000).nullable().optional();
export const interventionInput = z.object({
  title: z.string().trim().min(2).max(200),
  status: z.enum(STATUSES).optional(),
  services: z.array(z.string().max(80)).max(10).optional(),
  surfaceM2: z.number().int().min(0).max(100000).nullable().optional(),
  address: text, postalCode: text, city: text,
  scheduledAt: z.string().datetime({ offset: true }).nullable().optional(),
  durationMin: z.number().int().min(15).max(24 * 60).optional(),
  amountHt: z.number().int().min(0).max(10_000_000).nullable().optional(),
  vatRate: z.number().min(0).max(30).optional(),
  invoiceRef: text, flightZone: text, authorization: text, products: text, weatherNote: text,
  beforePhotosUrl: text, afterPhotosUrl: text, notes: z.string().max(20000).nullable().optional(),
  leadId: z.string().max(64).nullable().optional(),
  dealId: z.string().max(64).nullable().optional(),
  pilotId: z.string().max(64).nullable().optional(),
}).strict();
export type InterventionInput = z.infer<typeof interventionInput>;

/** Convertit l'entrée validée en données Prisma (dates, champs vides → null). */
export function toData(b: Partial<InterventionInput>) {
  const data: Record<string, unknown> = { ...b };
  if (b.scheduledAt !== undefined) data.scheduledAt = b.scheduledAt ? new Date(b.scheduledAt) : null;
  for (const [k, v] of Object.entries(data)) if (typeof v === "string" && !v.trim() && k !== "title") data[k] = null;
  return data;
}

/** Effets d'un changement de statut : dates, pipeline, chronologie du prospect. */
export async function afterStatusChange(i: Intervention, previous: Intervention["status"] | null, actorId: string) {
  if (previous === i.status) return;
  if (i.status === "DONE" && !i.doneAt) await prisma.intervention.update({ where: { id: i.id }, data: { doneAt: new Date() } });
  if (i.status === "SCHEDULED" && previous === "TO_SCHEDULE" && !i.scheduledAt) return;
  if (i.leadId) {
    await prisma.activity.create({
      data: { type: "SYSTEM", title: `Chantier « ${i.title} » : ${STATUS_LABEL[i.status]}`, leadId: i.leadId, dealId: i.dealId, userId: actorId, metadata: { interventionId: i.id } },
    });
    if (i.status === "DONE") {
      // Après le chantier : demander un avis et proposer l'entretien dans 2 ans environ
      await prisma.task.create({ data: { title: `Demander un avis client — ${i.title}`, priority: "MEDIUM", dueAt: new Date(Date.now() + 3 * 86_400_000), leadId: i.leadId, ownerId: actorId, creatorId: actorId } });
      await prisma.lead.update({ where: { id: i.leadId }, data: { status: "WON", nextFollowUpAt: new Date(Date.now() + 700 * 86_400_000) } }).catch(() => {});
    }
  }
}

export const STATUS_LABEL: Record<Intervention["status"], string> = {
  TO_SCHEDULE: "à planifier", SCHEDULED: "planifié", WEATHER_HOLD: "reporté (météo)", IN_PROGRESS: "en cours",
  DONE: "réalisé", INVOICED: "facturé", PAID: "payé", CANCELED: "annulé",
};

/** Une création de chantier signe l'opportunité liée (ou celle ouverte du prospect). */
export async function onInterventionCreated(i: Intervention, actorId: string) {
  if (i.dealId) {
    const deal = await prisma.deal.findUnique({ where: { id: i.dealId } });
    if (deal && deal.stage !== "WON") await prisma.deal.update({ where: { id: deal.id }, data: { stage: "WON", probability: 100, signedAt: deal.signedAt ?? new Date(), ...(i.amountHt && !deal.value ? { value: i.amountHt } : {}) } });
  } else if (i.leadId) {
    await advanceDealForLead(i.leadId, "WON", actorId, i.amountHt ? { value: i.amountHt } : undefined);
  }
  if (i.leadId) await prisma.activity.create({ data: { type: "SYSTEM", title: `Chantier créé : ${i.title}`, leadId: i.leadId, dealId: i.dealId, userId: actorId, metadata: { interventionId: i.id } } });
}

/**
 * Inscrit (ou met à jour / retire) le chantier dans l'agenda Google du pilote, s'il a
 * connecté Google. Jamais bloquant.
 */
export async function syncInterventionCalendar(i: Intervention) {
  if (!i.pilotId) return;
  try {
    const calendar = await getCalendarClientForUser(i.pilotId);
    if (!calendar) return;
    const cancel = !i.scheduledAt || ["CANCELED", "WEATHER_HOLD", "TO_SCHEDULE"].includes(i.status);
    if (cancel) {
      if (i.googleEventId) {
        await calendar.events.delete({ calendarId: "primary", eventId: i.googleEventId }).catch(() => {});
        await prisma.intervention.update({ where: { id: i.id }, data: { googleEventId: null } });
      }
      return;
    }
    const start = i.scheduledAt!;
    const end = new Date(start.getTime() + i.durationMin * 60_000);
    const requestBody = {
      summary: `🚁 ${i.title}`,
      location: [i.address, i.postalCode, i.city].filter(Boolean).join(" ") || undefined,
      description: [i.services.join(", "), i.surfaceM2 ? `${i.surfaceM2} m²` : "", i.notes ?? "", `CRM : ${process.env.NEXTAUTH_URL ?? ""}/interventions/${i.id}`].filter(Boolean).join("\n"),
      start: { dateTime: start.toISOString(), timeZone: "Europe/Paris" },
      end: { dateTime: end.toISOString(), timeZone: "Europe/Paris" },
    };
    if (i.googleEventId) {
      await calendar.events.update({ calendarId: "primary", eventId: i.googleEventId, requestBody });
    } else {
      const res = await calendar.events.insert({ calendarId: "primary", requestBody });
      if (res.data.id) await prisma.intervention.update({ where: { id: i.id }, data: { googleEventId: res.data.id } });
    }
  } catch (e) {
    console.error("[interventions] calendar sync failed", e instanceof Error ? e.message : e);
  }
}
