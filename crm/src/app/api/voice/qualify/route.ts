import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { auth } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { CALL_OUTCOME_META } from "@/lib/constants";
import { apiBody, apiHandler, ApiError } from "@/lib/api-helpers";
import type { CallOutcome, LeadStatus, Role } from "@prisma/client";

const OUTCOMES = Object.keys(CALL_OUTCOME_META) as [CallOutcome, ...CallOutcome[]];
const input = z.object({
  leadId: z.string().max(64),
  callSid: z.string().max(64).optional().nullable(),
  outcome: z.enum(OUTCOMES),
  notes: z.string().max(10_000).optional(),
  followUpAt: z.string().datetime({ offset: true }).optional().nullable(),
  rdvAt: z.string().datetime({ offset: true }).optional().nullable(),
}).strict();

const STATUS: Partial<Record<CallOutcome, LeadStatus>> = { INTERESTED: "INTERESTED", MEETING_BOOKED: "BOOKED_CALL", NOT_INTERESTED: "LOST" };

/** Qualification d'un appel passé depuis le CRM : issue, notes, rappel ou visite. */
export async function POST(req: Request) {
  return apiHandler(async () => {
    const session = await auth();
    if (!session?.user) throw new ApiError("Connexion requise", 401);
    if (!can(session.user.role as Role, "call.log")) throw new ApiError("Accès refusé", 403);
    const b = input.parse(await apiBody(req));
    const me = session.user.id;
    const lead = await prisma.lead.findFirst({ where: { id: b.leadId, ...(session.user.role === "SALES" ? { ownerId: me } : {}) }, select: { id: true, firstName: true, lastName: true, companyName: true, ownerId: true } });
    if (!lead) throw new ApiError("Prospect introuvable", 404);
    const name = [lead.firstName, lead.lastName].filter(Boolean).join(" ") || lead.companyName || "le prospect";
    const label = CALL_OUTCOME_META[b.outcome].label;
    const notes = b.notes?.trim() || null;

    const existing = b.callSid ? await prisma.call.findUnique({ where: { externalId: `twilio:${b.callSid}` } }) : null;
    if (existing && existing.leadId !== lead.id) throw new ApiError("Appel introuvable", 404);
    const data = { outcome: b.outcome, notes, outcomeLabel: `Qualification : ${label}` };
    const call = existing
      ? await prisma.call.update({ where: { id: existing.id }, data })
      : await prisma.call.create({ data: { ...data, leadId: lead.id, userId: me, source: "crm-voice", endedAt: new Date(), ...(b.callSid ? { externalId: `twilio:${b.callSid}` } : {}) } });

    await prisma.activity.create({ data: { type: "CALL", title: `a qualifié l'appel — ${label}`, description: notes, leadId: lead.id, userId: me, metadata: { source: "crm-voice", callId: call.id } } });
    const status = STATUS[b.outcome];
    const followUp = b.followUpAt ? new Date(b.followUpAt) : null;
    await prisma.lead.update({ where: { id: lead.id }, data: { lastContactAt: new Date(), ...(status ? { status } : {}), ...(followUp ? { nextFollowUpAt: followUp } : {}) } });

    const owner = lead.ownerId ?? me;
    if (b.outcome === "CALLBACK_SCHEDULED") {
      await prisma.task.create({ data: { title: `Rappeler ${name}`, description: notes, priority: "MEDIUM", dueAt: followUp ?? new Date(Date.now() + 86_400_000), leadId: lead.id, ownerId: owner, creatorId: me } });
    }
    if (b.outcome === "MEETING_BOOKED") {
      const startsAt = b.rdvAt ? new Date(b.rdvAt) : null;
      if (startsAt) await prisma.appointment.create({ data: { title: `Visite / RDV — ${name}`, startsAt, durationMin: 60, leadId: lead.id, userId: me, attendeeName: name, description: notes } });
      else await prisma.task.create({ data: { title: `Fixer la date de la visite avec ${name}`, priority: "HIGH", dueAt: new Date(Date.now() + 86_400_000), leadId: lead.id, ownerId: owner, creatorId: me } });
    }
    return NextResponse.json({ ok: true, callId: call.id });
  });
}
