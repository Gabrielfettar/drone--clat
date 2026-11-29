import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import {
  DISPOSITION_LABELS, DISPOSITION_TO_LEAD_STATUS, DISPOSITION_TO_OUTCOME, dialerSecret, mapCompletedOutcome, verifySignature,
} from "@/lib/dialer-link";

export const dynamic = "force-dynamic";

type CompletedEvent = {
  type: "call.completed"; eventId: string; at: string; callSid: string; crmLeadId: string;
  outcome: string; amd?: string; duration?: number; dialerUser?: string;
};
type QualifiedEvent = {
  type: "call.qualified"; eventId: string; at: string; callSid: string; crmLeadId: string;
  disposition: string; notes?: string; rdvAt?: string | null; dialerUser?: string;
};
type DialerEvent = CompletedEvent | QualifiedEvent;

const dayFromNow = () => new Date(Date.now() + 24 * 3600 * 1000);

/** Reçoit les événements du dialer. Idempotent : un même appel (callSid) ne crée jamais deux fois les mêmes lignes. */
export async function POST(req: Request) {
  const secret = dialerSecret();
  if (!secret) return NextResponse.json({ error: "Dialer link not configured" }, { status: 503 });

  const raw = await req.text();
  const ok = verifySignature(secret, req.headers.get("x-crm-timestamp"), raw, req.headers.get("x-crm-signature"));
  if (!ok) return NextResponse.json({ error: "Invalid signature" }, { status: 401 });

  let event: DialerEvent;
  try { event = JSON.parse(raw); } catch { return NextResponse.json({ error: "Invalid JSON" }, { status: 400 }); }
  if (!event?.crmLeadId || !event.callSid) return NextResponse.json({ error: "Invalid payload" }, { status: 400 });

  const lead = await prisma.lead.findUnique({
    where: { id: event.crmLeadId },
    select: { id: true, firstName: true, lastName: true, companyName: true },
  });
  // Lead supprimé côté CRM : on acquitte pour que le dialer ne renvoie pas indéfiniment.
  if (!lead) return NextResponse.json({ ok: true, ignored: "lead_not_found" });

  const externalId = `dialer:${event.callSid}`;
  const endedAt = event.at ? new Date(event.at) : new Date();
  const leadName = [lead.firstName, lead.lastName].filter(Boolean).join(" ") || lead.companyName || "le prospect";
  const existing = await prisma.call.findUnique({ where: { externalId } });

  if (event.type === "call.completed") {
    if (existing) {
      // Déjà enregistré : on ne met à jour que la durée (la qualification peut avoir changé l'issue).
      await prisma.call.update({ where: { id: existing.id }, data: { duration: Math.max(0, event.duration ?? 0) } });
      return NextResponse.json({ ok: true, duplicate: true });
    }
    const outcome = mapCompletedOutcome(event.outcome, event.amd);
    await prisma.call.create({
      data: {
        leadId: lead.id, source: "dialer", externalId, outcome,
        duration: Math.max(0, event.duration ?? 0), endedAt,
        outcomeLabel: event.dialerUser ? `Appelant : ${event.dialerUser}` : "Appel dialer",
      },
    });
    await prisma.activity.create({
      data: { type: "CALL", title: `a appelé ${leadName} via le dialer`, description: `Issue : ${outcome}`, leadId: lead.id, metadata: { source: "dialer", callSid: event.callSid } },
    });
    await prisma.lead.update({ where: { id: lead.id }, data: { lastContactAt: endedAt } });
    return NextResponse.json({ ok: true });
  }

  if (event.type === "call.qualified") {
    const outcome = DISPOSITION_TO_OUTCOME[event.disposition];
    if (!outcome) return NextResponse.json({ error: "Unknown disposition" }, { status: 400 });
    // Même qualification reçue deux fois : rien à faire.
    if (existing && existing.outcome === outcome) return NextResponse.json({ ok: true, duplicate: true });

    const label = DISPOSITION_LABELS[event.disposition] ?? event.disposition;
    if (existing) {
      await prisma.call.update({ where: { id: existing.id }, data: { outcome, notes: event.notes || null, outcomeLabel: `Qualification : ${label}` } });
    } else {
      await prisma.call.create({
        data: { leadId: lead.id, source: "dialer", externalId, outcome, notes: event.notes || null, outcomeLabel: `Qualification : ${label}`, endedAt },
      });
    }
    await prisma.activity.create({
      data: { type: "CALL", title: `a qualifié un appel (dialer) — ${label}`, description: event.notes || null, leadId: lead.id, metadata: { source: "dialer", callSid: event.callSid } },
    });

    const leadStatus = DISPOSITION_TO_LEAD_STATUS[event.disposition];
    if (leadStatus) await prisma.lead.update({ where: { id: lead.id }, data: { status: leadStatus, lastContactAt: endedAt } });

    if (event.disposition === "rdv") {
      const startsAt = event.rdvAt ? new Date(event.rdvAt) : null;
      if (startsAt && !isNaN(startsAt.getTime())) {
        await prisma.appointment.create({
          data: { title: `RDV — ${leadName}`, startsAt, durationMin: 30, leadId: lead.id, attendeeName: leadName },
        });
      } else {
        // RDV pris sans date précise : une tâche pour la fixer.
        await prisma.task.create({
          data: { title: `Fixer la date du RDV avec ${leadName}`, priority: "HIGH", dueAt: dayFromNow(), leadId: lead.id },
        });
      }
    }
    if (event.disposition === "a_suivre") {
      await prisma.task.create({
        data: { title: `Rappeler ${leadName} (dialer)`, priority: "MEDIUM", dueAt: dayFromNow(), leadId: lead.id },
      });
    }
    return NextResponse.json({ ok: true });
  }

  return NextResponse.json({ error: "Unknown event type" }, { status: 400 });
}
