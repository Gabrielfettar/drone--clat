import { NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { logAudit } from "@/lib/audit";
import { interventionReportPdf, loadReportIntervention, markReviewBySms, reviewSettings, sendReport, sendReviewRequest } from "@/lib/intervention-report";
import type { Role } from "@prisma/client";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/** Télécharge le rapport d'intervention en PDF. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });
  if (!can(session.user.role as Role, "intervention.read")) return NextResponse.json({ error: "Accès refusé" }, { status: 403 });
  const { id } = await params;
  const i = await loadReportIntervention(id);
  if (!i) return NextResponse.json({ error: "Chantier introuvable" }, { status: 404 });
  const pdf = await interventionReportPdf(i, (await reviewSettings()).googleReviewUrl);
  return new NextResponse(new Uint8Array(pdf), { headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="Rapport-intervention-${i.number}.pdf"` } });
}

const body = z.object({ action: z.enum(["send-report", "send-review", "sms-review"]) }).strict();

/** Envois au client, toujours sur un clic : rapport par e-mail, demande d'avis par e-mail, ou SMS noté. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });
  if (!can(session.user.role as Role, "intervention.write")) return NextResponse.json({ error: "Accès refusé" }, { status: 403 });
  const { id } = await params;
  const parsed = body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Requête invalide" }, { status: 400 });
  const { action } = parsed.data;
  if (action === "sms-review") {
    await markReviewBySms(id, session.user.id);
    return NextResponse.json({ ok: true });
  }
  const r = action === "send-report" ? await sendReport(id, session.user.id) : await sendReviewRequest(id, session.user.id);
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: 422 });
  await logAudit({ userId: session.user.id, action: action === "send-report" ? "intervention.report_sent" : "intervention.review_requested", entityType: "intervention", entityId: id, metadata: { to: r.to } });
  return NextResponse.json(r);
}
