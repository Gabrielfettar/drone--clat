import { NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { prisma } from "@/lib/db";
import { draftLeadFollowUp, sendFollowUpNow } from "@/lib/lead-followups";
import { logAudit } from "@/lib/audit";
import type { Role } from "@prisma/client";

export const maxDuration = 120;

async function actor(req: Request, leadId: string) {
  const session = await auth();
  if (!session?.user) return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  const role = session.user.role as Role;
  const lead = await prisma.lead.findFirst({ where: { id: leadId, ...(role === "SALES" ? { ownerId: session.user.id } : {}) }, select: { id: true, email: true } });
  if (!lead) return { error: NextResponse.json({ error: "Prospect introuvable" }, { status: 404 }) };
  return { session, role, lead };
}

const postSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("draft"), guidance: z.string().max(2000).optional() }).strict(),
  z.object({
    action: z.literal("create"),
    accountId: z.string().min(1), toEmail: z.string().email(),
    subject: z.string().min(1).max(500), body: z.string().min(1).max(30000),
    scheduledAt: z.string().datetime().nullable().optional(), // null → envoi immédiat
  }).strict(),
  z.object({ action: z.literal("cancel"), id: z.string().min(1) }).strict(),
  z.object({ action: z.literal("send"), id: z.string().min(1) }).strict(),
]);

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await actor(_, id);
  if ("error" in ctx) return ctx.error;
  const followUps = await prisma.leadFollowUp.findMany({
    where: { leadId: id }, orderBy: { scheduledAt: "desc" }, take: 30,
    select: { id: true, toEmail: true, subject: true, scheduledAt: true, status: true, sentAt: true, error: true, createdAt: true },
  });
  return NextResponse.json({ followUps });
}

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await actor(req, id);
  if ("error" in ctx) return ctx.error;
  if (!can(ctx.role, "call.log")) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const parsed = postSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid" }, { status: 400 });
  const input = parsed.data;

  try {
    if (input.action === "draft") {
      return NextResponse.json(await draftLeadFollowUp({ leadId: id, userId: ctx.session.user.id, guidance: input.guidance }));
    }
    if (input.action === "create") {
      const sendNow = !input.scheduledAt;
      const fu = await prisma.leadFollowUp.create({
        data: {
          ownerId: ctx.session.user.id, leadId: id, accountId: input.accountId,
          toEmail: input.toEmail.trim().toLowerCase(), subject: input.subject, body: input.body,
          scheduledAt: input.scheduledAt ? new Date(input.scheduledAt) : new Date(),
          status: "SCHEDULED",
        },
      });
      await prisma.activity.create({
        data: { type: "SYSTEM", title: sendNow ? "Relance envoyée manuellement" : "Relance programmée", description: sendNow ? input.subject : `« ${input.subject} » prévue le ${new Date(input.scheduledAt!).toLocaleString("fr-FR", { timeZone: "Europe/Paris" })} pour ${input.toEmail}`, leadId: id, userId: ctx.session.user.id },
      });
      await logAudit({ userId: ctx.session.user.id, action: "lead.followup.schedule", entityType: "LeadFollowUp", entityId: fu.id, metadata: { scheduledAt: fu.scheduledAt, sendNow } });
      if (sendNow) {
        const result = await sendFollowUpNow(fu.id, ctx.session.user.id);
        return NextResponse.json({ id: fu.id, sent: true, ...result });
      }
      return NextResponse.json({ id: fu.id, sent: false });
    }
    if (input.action === "cancel") {
      const updated = await prisma.leadFollowUp.updateMany({ where: { id: input.id, leadId: id, ownerId: ctx.session.user.id, status: { in: ["SCHEDULED", "FAILED"] } }, data: { status: "CANCELLED" } });
      if (!updated.count) return NextResponse.json({ error: "Relance introuvable ou déjà envoyée" }, { status: 404 });
      await prisma.activity.create({ data: { type: "SYSTEM", title: "Relance annulée", leadId: id, userId: ctx.session.user.id } });
      return NextResponse.json({ ok: true });
    }
    // action === "send"
    const fu = await prisma.leadFollowUp.findFirst({ where: { id: input.id, leadId: id, ownerId: ctx.session.user.id } });
    if (!fu) return NextResponse.json({ error: "Relance introuvable" }, { status: 404 });
    return NextResponse.json({ sent: true, ...(await sendFollowUpNow(fu.id, ctx.session.user.id)) });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Opération impossible" }, { status: 502 });
  }
}
