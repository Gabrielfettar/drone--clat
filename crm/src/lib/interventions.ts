import { z } from "zod";
import { prisma } from "@/lib/db";
import { getCalendarClientForUser } from "@/lib/google";
import { advanceDealForLead } from "@/lib/deal-sync";
import { isAutomationOn, recordAutomation } from "@/lib/automations";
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
  droneId: z.string().max(64).nullable().optional(),
  crewIds: z.array(z.string().max(64)).max(12).optional(),
}).strict();
export type InterventionInput = z.infer<typeof interventionInput>;

/** Convertit l'entrée validée en données Prisma (dates, champs vides → null). */
export function toData(b: Partial<InterventionInput>, mode: "create" | "update" = "create") {
  const { crewIds, ...rest } = b;
  const data: Record<string, unknown> = { ...rest };
  if (crewIds !== undefined) {
    const ids = [...new Set(crewIds)].filter((id) => id !== b.pilotId).map((id) => ({ id }));
    data.crew = mode === "create" ? { connect: ids } : { set: ids };
  }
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
      // La tâche va au responsable commercial du client (pas à l'équipe terrain, qui ne voit pas les tâches)
      const review = await isAutomationOn("intervention.done_review");
      if (review) {
        const lead = await prisma.lead.findUnique({ where: { id: i.leadId }, select: { ownerId: true } });
        const owner = lead?.ownerId ?? actorId;
        await prisma.task.create({ data: { title: `Envoyer le rapport et demander un avis — ${i.title}`, priority: "MEDIUM", dueAt: new Date(Date.now() + 3 * 86_400_000), leadId: i.leadId, ownerId: owner, creatorId: actorId } });
        await recordAutomation("intervention.done_review", `Rapport et avis à envoyer — ${i.title}`, `/interventions/${i.id}`);
      }
      await prisma.lead.update({ where: { id: i.leadId }, data: { status: "WON", ...(review ? { nextFollowUpAt: new Date(Date.now() + 700 * 86_400_000) } : {}) } }).catch(() => {});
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
 * Inscrit (ou met à jour / retire) le chantier dans Google Agenda et invite l'équipe.
 * L'événement est créé dans l'agenda du responsable s'il a connecté Google, sinon dans celui
 * de la personne qui planifie ; le responsable et les équipiers sont invités par email
 * (ils le reçoivent dans leur propre agenda, Gmail ou autre). Jamais bloquant.
 */
export async function syncInterventionCalendar(i: Intervention, actorId?: string) {
  if (!(await isAutomationOn("intervention.calendar"))) return;
  try {
    const full = await prisma.intervention.findUnique({
      where: { id: i.id },
      select: { pilot: { select: { id: true, email: true, googleRefreshToken: true } }, crew: { select: { email: true } } },
    });
    const cancel = !i.scheduledAt || ["CANCELED", "WEATHER_HOLD", "TO_SCHEDULE"].includes(i.status) || (!i.pilotId && !full?.crew.length);
    const ownerId = i.googleEventOwnerId ?? (full?.pilot?.googleRefreshToken ? full.pilot.id : actorId);
    if (!ownerId) return;
    const calendar = await getCalendarClientForUser(ownerId);
    if (!calendar) return;
    if (cancel) {
      if (i.googleEventId) {
        await calendar.events.delete({ calendarId: "primary", eventId: i.googleEventId, sendUpdates: "all" }).catch(() => {});
        await prisma.intervention.update({ where: { id: i.id }, data: { googleEventId: null, googleEventOwnerId: null } }).catch(() => {});
      }
      return;
    }
    const owner = await prisma.user.findUnique({ where: { id: ownerId }, select: { email: true, googleEmail: true } });
    const ownerEmails = new Set([owner?.email, owner?.googleEmail].filter(Boolean).map((e) => e!.toLowerCase()));
    const attendees = [full?.pilot?.email, ...(full?.crew.map((c) => c.email) ?? [])]
      .filter((e): e is string => Boolean(e) && !ownerEmails.has(e!.toLowerCase()))
      .map((email) => ({ email }));
    const start = i.scheduledAt!;
    const end = new Date(start.getTime() + i.durationMin * 60_000);
    const base = (process.env.NEXTAUTH_URL ?? "").replace(/\/+$/, "");
    const requestBody = {
      summary: `🚁 ${i.title}`,
      location: [i.address, i.postalCode, i.city].filter(Boolean).join(" ") || undefined,
      description: [i.services.join(", "), i.surfaceM2 ? `${i.surfaceM2} m²` : "", i.notes ?? "", base ? `Fiche chantier : ${base}/mes-chantiers/${i.id}` : ""].filter(Boolean).join("\n"),
      start: { dateTime: start.toISOString(), timeZone: "Europe/Paris" },
      end: { dateTime: end.toISOString(), timeZone: "Europe/Paris" },
      attendees,
    };
    if (i.googleEventId) {
      await calendar.events.update({ calendarId: "primary", eventId: i.googleEventId, sendUpdates: "all", requestBody });
    } else {
      const res = await calendar.events.insert({ calendarId: "primary", sendUpdates: "all", requestBody });
      if (res.data.id) await prisma.intervention.update({ where: { id: i.id }, data: { googleEventId: res.data.id, googleEventOwnerId: ownerId } });
    }
  } catch (e) {
    console.error("[interventions] calendar sync failed", e instanceof Error ? e.message : e);
  }
}
