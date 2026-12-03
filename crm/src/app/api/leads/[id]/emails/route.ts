import { NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { prisma } from "@/lib/db";
import { leadScope } from "@/lib/lead-access";
import { logAudit } from "@/lib/audit";
import { draftProposal, draftReply } from "@/lib/lead-mail-drafts";
import { sendLeadEmail } from "@/lib/mail-history";
import type { Role } from "@prisma/client";

export const maxDuration = 120;

const schema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("draft"),
    kind: z.enum(["reply", "proposal"]),
    messageId: z.string().min(1).nullable().optional(),
    useAi: z.boolean().optional(),
    guidance: z.string().max(2000).optional(),
  }).strict(),
  z.object({
    action: z.literal("send"),
    to: z.string().trim().email(),
    subject: z.string().trim().min(1, "Objet vide").max(500),
    body: z.string().trim().min(1, "Message vide").max(30_000),
    replyToId: z.string().min(1).nullable().optional(),
    accountId: z.string().min(1).nullable().optional(),
    kind: z.enum(["reply", "proposal", "new"]),
  }).strict(),
]);

/** Mails depuis la fiche prospect : brouillon (réponse ou proposition) puis envoi après relecture. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const role = session.user.role as Role;
  if (!can(role, "call.log")) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const scope = leadScope(role, session.user.id);
  const { id } = await params;
  const lead = scope ? await prisma.lead.findFirst({ where: { id, ...scope }, select: { id: true } }) : null;
  if (!lead) return NextResponse.json({ error: "Prospect introuvable" }, { status: 404 });
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Requête invalide" }, { status: 400 });
  const input = parsed.data;
  try {
    if (input.action === "draft") {
      const draft = input.kind === "proposal"
        ? await draftProposal(id, session.user.id, { useAi: input.useAi, guidance: input.guidance })
        : await draftReply(id, session.user.id, { messageId: input.messageId, guidance: input.guidance });
      return NextResponse.json(draft);
    }
    const origin = input.kind === "proposal" ? "CRM_PROPOSAL" : input.replyToId ? "CRM_REPLY" : "CRM_COMPOSE";
    const result = await sendLeadEmail({ leadId: id, userId: session.user.id, to: input.to, subject: input.subject, body: input.body, replyToId: input.replyToId, accountId: input.accountId, origin });
    await logAudit({ userId: session.user.id, action: "lead.email.send", entityType: "Lead", entityId: id, metadata: { origin, inboxMessageId: result.id } });
    return NextResponse.json({ ok: true, ...result });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Envoi impossible" }, { status: 502 });
  }
}
