import { prisma } from "@/lib/db";
import { readMailbox } from "@/lib/mailbox";
import { extractAddresses } from "@/lib/mail-history-core";
import type { OutreachAccount } from "@prisma/client";

/** Inscription des mails envoyés par le CRM dans l'historique (sans dépendance vers l'envoi, pour éviter les imports circulaires). */

/** Fiche prospect correspondant à l'une des adresses (la plus récemment mise à jour si plusieurs). */
export async function leadIdForAddresses(addresses: string[]) {
  const emails = addresses.map((a) => a.toLowerCase()).filter(Boolean);
  if (!emails.length) return null;
  const lead = await prisma.lead.findFirst({
    where: { OR: emails.map((email) => ({ email: { equals: email, mode: "insensitive" as const } })) },
    orderBy: { updatedAt: "desc" },
    select: { id: true },
  });
  return lead?.id ?? null;
}

/** Enregistre un mail parti du CRM dans l'historique (fiche prospect + « Envoyés » de la boîte de réception). */
export async function recordOutgoingMail(input: {
  account: OutreachAccount;
  ownerId: string;
  leadId?: string | null;
  to: string;
  subject: string;
  text: string;
  messageId?: string | null;
  inReplyTo?: string | null;
  origin: string;
}) {
  const mailbox = readMailbox(input.account);
  const leadId = input.leadId ?? (await leadIdForAddresses(extractAddresses(input.to)));
  return prisma.inboxMessage.create({
    data: {
      accountId: input.account.id,
      ownerId: input.ownerId,
      direction: "OUT",
      origin: input.origin,
      messageId: input.messageId ?? null,
      inReplyTo: input.inReplyTo ?? null,
      fromName: mailbox.fromName,
      fromEmail: mailbox.fromAddress.toLowerCase(),
      toEmail: input.to,
      subject: input.subject,
      text: input.text.slice(0, 50_000),
      snippet: input.text.replace(/\s+/g, " ").slice(0, 200),
      receivedAt: new Date(),
      read: true,
      leadId,
    },
  });
}
