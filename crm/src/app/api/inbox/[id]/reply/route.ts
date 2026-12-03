import { NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { prisma } from "@/lib/db";
import { inboxMessageWhere } from "@/lib/inbox-access";
import { readMailbox } from "@/lib/mailbox";
import { sendFromAccount } from "@/lib/outreach-providers";
import type { Role } from "@prisma/client";

const schema = z.object({ body: z.string().trim().min(1).max(20_000) });

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!can(session.user.role as Role, "call.log")) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Message vide" }, { status: 400 });
  const { id } = await params;

  const original = await prisma.inboxMessage.findFirst({ where: { AND: [{ id }, inboxMessageWhere(session.user.id)] }, include: { account: true } });
  if (!original) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const mailbox = readMailbox(original.account);
  const subject = /^re\s*:/i.test(original.subject) ? original.subject : `Re: ${original.subject}`;
  const quoted = (original.text ?? "").split("\n").map((l) => `> ${l}`).join("\n");
  const text = [parsed.data.body, mailbox.signature.trim(), `Le ${original.receivedAt.toLocaleString("fr-FR", { timeZone: "Europe/Paris" })}, ${original.fromName ?? original.fromEmail} a écrit :\n${quoted}`]
    .filter(Boolean)
    .join("\n\n");

  const sent = await sendFromAccount(original.account, {
    to: original.fromEmail,
    subject,
    text,
    inReplyTo: original.messageId ?? undefined,
  });
  if (!sent.ok) return NextResponse.json({ error: sent.error }, { status: 502 });

  const reply = await prisma.inboxMessage.create({
    data: {
      accountId: original.accountId,
      ownerId: session.user.id,
      direction: "OUT",
      origin: "CRM_REPLY",
      messageId: sent.messageId ?? null,
      inReplyTo: original.messageId,
      fromName: mailbox.fromName,
      fromEmail: mailbox.fromAddress.toLowerCase(),
      toEmail: original.fromEmail,
      subject,
      text: parsed.data.body,
      snippet: parsed.data.body.replace(/\s+/g, " ").slice(0, 200),
      receivedAt: new Date(),
      read: true,
      leadId: original.leadId,
    },
  });
  await prisma.inboxMessage.update({ where: { id: original.id }, data: { read: true } });
  if (original.leadId) {
    await prisma.activity.create({
      data: { type: "EMAIL", title: "Réponse envoyée depuis la boîte de réception", description: subject, leadId: original.leadId, userId: session.user.id },
    });
  }
  return NextResponse.json({ reply });
}
