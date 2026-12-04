import { NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { findLeadForMeeting, importMeetingNotes } from "@/lib/meeting-notes";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

/**
 * Réception automatique des comptes rendus de rendez-vous (Wispr Flow via une automatisation,
 * ou tout autre outil de prise de notes). En-tête `x-inbound-secret` = CRM_INBOUND_SECRET.
 * La fiche est retrouvée par leadId, puis e-mail des participants, téléphone, enfin nom dans le titre.
 */
function authorized(header: string | null) {
  const secret = process.env.CRM_INBOUND_SECRET ?? "";
  if (!secret || !header) return false;
  const a = Buffer.from(secret), b = Buffer.from(header);
  return a.length === b.length && timingSafeEqual(a, b);
}

const schema = z.object({
  leadId: z.string().max(60).optional(),
  emails: z.array(z.string().max(200)).max(30).optional(),
  phones: z.array(z.string().max(40)).max(10).optional(),
  title: z.string().max(300).optional(),
  startsAt: z.string().datetime({ offset: true }).optional(),
  durationMin: z.number().int().min(1).max(600).optional(),
  notes: z.string().min(1).max(100_000),
  transcript: z.string().max(400_000).optional(),
  url: z.string().max(500).optional(),
  source: z.enum(["WISPR", "MANUEL"]).optional(),
});

export async function POST(req: Request) {
  if (!process.env.CRM_INBOUND_SECRET) return NextResponse.json({ error: "Réception non configurée (CRM_INBOUND_SECRET)" }, { status: 503 });
  if (!authorized(req.headers.get("x-inbound-secret"))) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Compte rendu incomplet" }, { status: 400 });
  const input = parsed.data;
  const leadId = await findLeadForMeeting({ leadId: input.leadId, emails: input.emails, phones: input.phones, title: input.title });
  if (!leadId) return NextResponse.json({ error: "Aucune fiche prospect ne correspond à ce rendez-vous" }, { status: 404 });
  const result = await importMeetingNotes({
    leadId, userId: null, title: input.title, startsAt: input.startsAt ? new Date(input.startsAt) : null, durationMin: input.durationMin,
    notes: input.notes, transcript: input.transcript, url: input.url?.startsWith("https://") ? input.url : null, source: input.source ?? "WISPR",
  });
  return NextResponse.json({ ok: true, leadId, ...result });
}
