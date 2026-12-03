import { prisma } from "@/lib/db";
import { aiConfigured, aiFastModel, claudeJson } from "@/lib/ai";
import { businessContext } from "@/lib/business";
import { insightsFromNotes, type MeetingInsights } from "@/lib/meeting-notes-core";
import type { Prisma } from "@prisma/client";

/**
 * Import d'un compte rendu de rendez-vous (Wispr Flow ou notes à la main) sur la fiche prospect :
 * rattaché au rendez-vous du même jour (créé s'il n'existe pas), découpé en données structurées
 * (besoins, objections, budget, délai, prochaines étapes…), prochaines étapes transformées en tâches.
 */

const SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["summary", "needs", "decisions", "objections", "nextSteps", "budget", "timeline", "decisionMaker", "temperature", "surfaceM2", "services"],
  properties: {
    summary: { type: "string", description: "2 phrases : où en est le client après ce rendez-vous" },
    needs: { type: "array", items: { type: "string" }, description: "Besoins et attentes exprimés par le client" },
    decisions: { type: "array", items: { type: "string" }, description: "Ce qui a été décidé ou validé" },
    objections: { type: "array", items: { type: "string" }, description: "Freins, objections, inquiétudes" },
    nextSteps: { type: "array", items: { type: "string" }, description: "Actions concrètes à faire par l'équipe Drone Éclat, une par ligne, verbe à l'infinitif" },
    budget: { type: ["string", "null"], description: "Budget ou prix évoqué, tel que dit, sinon null" },
    timeline: { type: ["string", "null"], description: "Délai ou période souhaitée, sinon null" },
    decisionMaker: { type: ["string", "null"], description: "Qui décide (le client, son conjoint, un syndic…), sinon null" },
    temperature: { type: ["string", "null"], enum: ["CHAUD", "TIEDE", "FROID", null], description: "Probabilité de signer" },
    surfaceM2: { type: ["integer", "null"], description: "Surface à traiter en m² si elle est dite, sinon null" },
    services: { type: "array", items: { type: "string" }, description: "Prestations évoquées (toiture, façade, bardage, panneaux solaires…)" },
  },
} as const;

type AiInsights = Omit<MeetingInsights, "facts" | "sections" | "source"> & { surfaceM2: number | null; services: string[] };

async function aiInsights(notes: string, transcript: string | null, leadLine: string): Promise<AiInsights> {
  const result = await claudeJson<AiInsights>({
    system: [{ type: "text", text: `Tu es l'assistant commercial de Drone Éclat. Tu lis le compte rendu d'un rendez-vous client et tu en tires des données structurées pour le CRM. N'invente rien : un champ absent reste vide ou null. Réponds en français.\n\n${businessContext()}` }],
    user: [{ type: "text", text: `Client : ${leadLine}\n\n## Notes du rendez-vous\n${notes.slice(0, 40_000)}${transcript ? `\n\n## Transcription\n${transcript.slice(0, 80_000)}` : ""}` }],
    schema: SCHEMA as unknown as Record<string, unknown>,
    maxTokens: 4000,
    model: aiFastModel(),
  });
  return result.data;
}

export type MeetingImport = {
  leadId: string;
  userId: string | null;
  title?: string | null;
  startsAt?: Date | null;
  durationMin?: number | null;
  notes: string;
  transcript?: string | null;
  url?: string | null;
  source: "WISPR" | "MANUEL";
  createTasks?: boolean;
};

export async function importMeetingNotes(input: MeetingImport) {
  const lead = await prisma.lead.findUniqueOrThrow({
    where: { id: input.leadId },
    select: { id: true, firstName: true, lastName: true, companyName: true, city: true, ownerId: true, surfaceM2: true, services: true },
  });
  const startsAt = input.startsAt ?? new Date();
  const notes = input.notes.trim();
  const transcript = input.transcript?.trim() || null;

  // Données structurées : lecture des sections, enrichie par l'IA si elle est configurée
  const parsed = insightsFromNotes(`${notes}\n${transcript ?? ""}`);
  let insights: MeetingInsights = parsed;
  let aiServices: string[] = [];
  let aiSurface: number | null = null;
  if (aiConfigured()) {
    try {
      const ai = await aiInsights(notes, transcript, `${lead.firstName} ${lead.lastName}${lead.companyName ? ` (${lead.companyName})` : ""}${lead.city ? `, ${lead.city}` : ""}`);
      insights = { ...parsed, ...ai, facts: parsed.facts, sections: parsed.sections, source: "IA" };
      aiServices = ai.services ?? [];
      aiSurface = ai.surfaceM2 ?? null;
    } catch (e) {
      console.error("[meeting-notes] IA indisponible, lecture simple", e instanceof Error ? e.message : e);
    }
  }

  // Le rendez-vous du même jour (± 12 h) reçoit le compte rendu, sinon on le crée
  const window = 12 * 3_600_000;
  const existing = await prisma.appointment.findFirst({
    where: { leadId: lead.id, startsAt: { gte: new Date(startsAt.getTime() - window), lte: new Date(startsAt.getTime() + window) }, status: { not: "CANCELED" } },
    orderBy: { startsAt: "asc" },
  });
  const data = {
    meetNotes: notes.slice(0, 100_000),
    meetTranscript: transcript?.slice(0, 400_000) ?? existing?.meetTranscript ?? null,
    notesSource: input.source,
    notesUrl: input.url ?? null,
    notesImportedAt: new Date(),
    insights: insights as unknown as Prisma.InputJsonValue,
  };
  const appointment = existing
    ? await prisma.appointment.update({ where: { id: existing.id }, data: { ...data, ...(existing.startsAt < new Date() && existing.status === "SCHEDULED" ? { status: "COMPLETED" } : {}) } })
    : await prisma.appointment.create({
        data: {
          ...data,
          title: input.title?.trim() || `Rendez-vous ${lead.firstName} ${lead.lastName}`.trim(),
          startsAt,
          durationMin: input.durationMin && input.durationMin > 0 ? Math.round(input.durationMin) : 30,
          status: startsAt < new Date() ? "COMPLETED" : "SCHEDULED",
          leadId: lead.id,
          userId: input.userId ?? lead.ownerId,
        },
      });

  // Tâches : une par prochaine étape, sans doublon si le compte rendu est réimporté
  let tasks = 0;
  if (input.createTasks !== false) {
    for (const [i, step] of insights.nextSteps.slice(0, 12).entries()) {
      const externalId = `meeting:${appointment.id}:${i}`;
      const created = await prisma.task.upsert({
        where: { externalId },
        create: {
          externalId, title: step.slice(0, 200), description: `Prochaine étape du rendez-vous « ${appointment.title} »${input.url ? `\n${input.url}` : ""}`,
          priority: "HIGH", dueAt: new Date(Date.now() + 2 * 86_400_000), leadId: lead.id,
          ownerId: input.userId ?? lead.ownerId, creatorId: input.userId,
        },
        update: { title: step.slice(0, 200) },
      }).catch(() => null);
      if (created) tasks += 1;
    }
  }

  // Fiche : on complète seulement ce qui est vide (jamais d'écrasement)
  const surface = aiSurface ?? parsed.facts.surfaceM2 ?? null;
  const fill: Prisma.LeadUpdateInput = { lastContactAt: startsAt < new Date() ? startsAt : undefined };
  if (!lead.surfaceM2 && surface) fill.surfaceM2 = surface;
  if (!lead.services.length && aiServices.length) fill.services = aiServices.slice(0, 6);
  await prisma.lead.update({ where: { id: lead.id }, data: fill }).catch(() => {});

  const label = input.source === "WISPR" ? "Wispr Flow" : "saisi à la main";
  await prisma.activity.create({
    data: {
      type: "MEETING",
      title: `Compte rendu de rendez-vous (${label})`,
      description: [
        insights.summary,
        insights.nextSteps.length ? `Prochaines étapes :\n${insights.nextSteps.map((s) => `- ${s}`).join("\n")}` : "",
        input.url ? `Notes complètes : ${input.url}` : "",
      ].filter(Boolean).join("\n\n").slice(0, 4000) || notes.slice(0, 1500),
      leadId: lead.id,
      userId: input.userId,
      metadata: { appointmentId: appointment.id, source: input.source, tasks },
    },
  });
  return { appointmentId: appointment.id, created: !existing, tasks, insights };
}

/** Trouve la fiche d'un rendez-vous reçu par l'API : id, puis e-mail, téléphone, enfin nom cité dans le titre. */
export async function findLeadForMeeting(input: { leadId?: string | null; emails?: string[]; phones?: string[]; title?: string | null }) {
  if (input.leadId) {
    const lead = await prisma.lead.findUnique({ where: { id: input.leadId }, select: { id: true } });
    if (lead) return lead.id;
  }
  const emails = (input.emails ?? []).map((e) => e.trim().toLowerCase()).filter(Boolean);
  if (emails.length) {
    const lead = await prisma.lead.findFirst({ where: { OR: emails.map((email) => ({ email: { equals: email, mode: "insensitive" as const } })) }, orderBy: { updatedAt: "desc" }, select: { id: true } });
    if (lead) return lead.id;
  }
  const phones = (input.phones ?? []).map((p) => p.replace(/[^\d+]/g, "")).filter((p) => p.length >= 9);
  for (const phone of phones) {
    const tail = phone.slice(-9);
    const lead = await prisma.lead.findFirst({ where: { phone: { contains: tail } }, orderBy: { updatedAt: "desc" }, select: { id: true } });
    if (lead) return lead.id;
  }
  const words = (input.title ?? "").split(/[^\p{L}-]+/u).filter((w) => w.length >= 3);
  if (words.length >= 2) {
    const candidates = await prisma.lead.findMany({
      where: { lastName: { in: words, mode: "insensitive" } },
      select: { id: true, firstName: true, lastName: true },
      take: 10,
    });
    const lower = words.map((w) => w.toLowerCase());
    const match = candidates.filter((c) => lower.includes(c.firstName.toLowerCase()));
    if (match.length === 1) return match[0].id;
  }
  return null;
}
