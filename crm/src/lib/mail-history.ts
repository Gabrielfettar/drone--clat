import { simpleParser } from "mailparser";
import { prisma } from "@/lib/db";
import { fetchSentFolder } from "@/lib/imap";
import { imapConfig, readMailbox } from "@/lib/mailbox";
import { replyHead } from "@/lib/outreach";
import { sendFromAccount } from "@/lib/outreach-providers";
import { pickSendingAccount } from "@/lib/quote-email";
import { inboxMessageWhere } from "@/lib/inbox-access";
import { counterpartAddresses, replySubject } from "@/lib/mail-history-core";
import { leadIdForAddresses, recordOutgoingMail } from "@/lib/mail-record";
import type { OutreachAccount, Prisma } from "@prisma/client";

/**
 * Historique mail complet d'un prospect, dans la boîte intégrée au CRM :
 * - chaque mail envoyé par le CRM (réponse, proposition, brochure, devis, relance) est enregistré ;
 * - le dossier « Envoyés » est relu pour les mails écrits depuis le webmail ou le téléphone ;
 * - les mails pas encore rattachés le sont dès qu'une fiche porte l'adresse.
 */

/** Relit le dossier « Envoyés » : les mails écrits hors du CRM rejoignent l'historique. */
export async function syncSentFolder(account: OutreachAccount, ownAddresses: Set<string>) {
  const imap = imapConfig(readMailbox(account));
  if (!imap) return { fetched: 0 };
  const result = await fetchSentFolder(imap, { folder: account.sentFolder, uidValidity: account.sentUidValidity, lastUid: account.sentLastUid });
  let fetched = 0;
  for (const raw of result.messages) {
    const env = raw.envelope ?? {};
    const subject = env.subject || "(sans objet)";
    if (subject.toUpperCase().includes("[WARMUP]")) continue;
    // Déjà connu : envoyé par le CRM (copie déposée dans « Envoyés ») ou relu lors d'une synchro précédente
    if (env.messageId && (await prisma.inboxMessage.findFirst({ where: { accountId: account.id, messageId: env.messageId }, select: { id: true } }))) continue;
    if (env.messageId && (await prisma.warmupMessage.findFirst({ where: { messageId: env.messageId }, select: { id: true } }))) continue;
    const to = (env.to ?? []).map((t) => t.address?.toLowerCase()).filter((a): a is string => Boolean(a));
    const external = to.filter((a) => !ownAddresses.has(a));
    if (!external.length) continue; // mail interne entre boîtes du CRM
    let text = "";
    if (raw.source) {
      try {
        const parsed = await simpleParser(raw.source);
        text = (parsed.text || (typeof parsed.html === "string" ? parsed.html.replace(/<[^>]+>/g, " ") : "")).trim();
      } catch {
        text = "";
      }
    }
    const mailbox = readMailbox(account);
    await prisma.inboxMessage.create({
      data: {
        accountId: account.id,
        ownerId: account.ownerId,
        direction: "OUT",
        origin: "MAILBOX_SENT",
        messageId: env.messageId || null,
        inReplyTo: env.inReplyTo || null,
        fromName: env.from?.[0]?.name || mailbox.fromName,
        fromEmail: (env.from?.[0]?.address || mailbox.fromAddress).toLowerCase(),
        toEmail: external.join(", "),
        subject,
        text: text.slice(0, 50_000),
        snippet: replyHead(text).replace(/\s+/g, " ").slice(0, 200),
        receivedAt: raw.internalDate ? new Date(raw.internalDate) : env.date ? new Date(env.date) : new Date(),
        read: true,
        leadId: await leadIdForAddresses(external),
      },
    }).then(() => { fetched += 1; }).catch((e) => console.error("[sent-sync]", e instanceof Error ? e.message : e));
  }
  await prisma.outreachAccount.update({
    where: { id: account.id },
    data: { sentFolder: result.folder, sentUidValidity: result.uidValidity, sentLastUid: result.lastUid },
  });
  return { fetched };
}

/**
 * Rattache aux fiches les mails restés orphelins (fiche créée après le mail, adresse corrigée…).
 * Limité aux 6 derniers mois et à un lot par passage.
 */
export async function linkOrphanMessages(limit = 300) {
  const since = new Date(Date.now() - 180 * 86_400_000);
  const orphans = await prisma.inboxMessage.findMany({
    where: { leadId: null, isWarmup: false, receivedAt: { gte: since } },
    orderBy: { receivedAt: "desc" },
    take: limit,
    select: { id: true, direction: true, fromEmail: true, toEmail: true, isAutomated: true },
  });
  const byAddress = new Map<string, string[]>();
  for (const m of orphans) {
    if (m.direction === "IN" && m.isAutomated) continue;
    for (const address of counterpartAddresses(m)) {
      byAddress.set(address, [...(byAddress.get(address) ?? []), m.id]);
    }
  }
  if (!byAddress.size) return { linked: 0 };
  const leads = await prisma.lead.findMany({
    where: { OR: [...byAddress.keys()].map((email) => ({ email: { equals: email, mode: "insensitive" as const } })) },
    orderBy: { updatedAt: "desc" },
    select: { id: true, email: true },
  });
  let linked = 0;
  const done = new Set<string>();
  for (const lead of leads) {
    const ids = (byAddress.get(lead.email!.toLowerCase()) ?? []).filter((id) => !done.has(id));
    if (!ids.length) continue;
    ids.forEach((id) => done.add(id));
    linked += (await prisma.inboxMessage.updateMany({ where: { id: { in: ids }, leadId: null }, data: { leadId: lead.id } })).count;
  }
  return { linked };
}

/** Tous les mails d'un prospect visibles par l'utilisateur (sa boîte + boîtes d'équipe partagées), du plus ancien au plus récent. */
export async function leadMailThread(lead: { id: string; email: string | null }, userId: string) {
  const address = lead.email?.trim().toLowerCase();
  const where: Prisma.InboxMessageWhereInput = {
    AND: [
      inboxMessageWhere(userId),
      { isWarmup: false },
      {
        OR: [
          { leadId: lead.id },
          ...(address ? [{ leadId: null, fromEmail: address }, { leadId: null, toEmail: { contains: address, mode: "insensitive" as const } }] : []),
        ],
      },
    ],
  };
  return prisma.inboxMessage.findMany({
    where,
    orderBy: { receivedAt: "asc" },
    take: 300,
    select: {
      id: true, direction: true, origin: true, fromName: true, fromEmail: true, toEmail: true, subject: true, text: true, snippet: true,
      receivedAt: true, isAutomated: true, isWarmup: true, read: true, draft: true, draftAction: true,
      account: { select: { id: true, name: true, config: true } },
      attachments: { select: { id: true, filename: true, size: true } },
    },
  });
}

/** Boîtes depuis lesquelles l'utilisateur peut écrire : les siennes et les boîtes d'équipe partagées. */
export async function sendableAccounts(userId: string) {
  return prisma.outreachAccount.findMany({
    where: { channel: "EMAIL", active: true, provider: "smtp", OR: [{ ownerId: userId }, { kind: "TEAM", shared: true }] },
    orderBy: [{ shared: "desc" }, { kind: "desc" }, { isDefault: "desc" }, { createdAt: "asc" }],
  });
}

/** Envoie un mail à un prospect depuis sa fiche (nouveau mail, réponse ou proposition), et l'inscrit partout. */
export async function sendLeadEmail(input: {
  leadId: string;
  userId: string;
  to: string;
  subject: string;
  body: string;
  replyToId?: string | null;
  accountId?: string | null;
  origin: "CRM_REPLY" | "CRM_COMPOSE" | "CRM_PROPOSAL";
}) {
  const original = input.replyToId
    ? await prisma.inboxMessage.findFirst({ where: { AND: [{ id: input.replyToId }, inboxMessageWhere(input.userId)] }, include: { account: true } })
    : null;
  const accounts = await sendableAccounts(input.userId);
  const account =
    (input.accountId ? accounts.find((a) => a.id === input.accountId) : null) ??
    (original && accounts.find((a) => a.id === original.accountId)) ??
    (await pickSendingAccount(input.userId));
  if (!account) throw new Error("Aucune boîte mail connectée au CRM (menu Boîtes mail).");
  const mailbox = readMailbox(account);
  const subject = original && input.origin === "CRM_REPLY" && !input.subject.trim() ? replySubject(original.subject) : input.subject.trim();
  const quoted = original?.text
    ? `Le ${original.receivedAt.toLocaleString("fr-FR", { timeZone: "Europe/Paris" })}, ${original.fromName ?? original.fromEmail} a écrit :\n${original.text.split("\n").map((l) => `> ${l}`).join("\n")}`
    : "";
  const text = [input.body.trim(), mailbox.signature.trim(), quoted].filter(Boolean).join("\n\n");
  const inReplyTo = original?.messageId ?? undefined;
  const sent = await sendFromAccount(account, { to: input.to, subject, text, inReplyTo });
  if (!sent.ok) throw new Error(sent.error ?? "Envoi impossible");

  const row = await recordOutgoingMail({
    account, ownerId: input.userId, leadId: input.leadId, to: input.to, subject, text: input.body.trim(),
    messageId: sent.messageId, inReplyTo: inReplyTo ?? null, origin: input.origin,
  });
  if (original && !original.read) await prisma.inboxMessage.update({ where: { id: original.id }, data: { read: true } });
  const title = input.origin === "CRM_PROPOSAL" ? "Proposition commerciale envoyée par e-mail" : input.origin === "CRM_REPLY" ? "Réponse envoyée par e-mail" : "E-mail envoyé";
  await prisma.activity.create({
    data: {
      type: "EMAIL", title,
      description: `${subject}\n\n${input.body.trim().slice(0, 1500)}`,
      leadId: input.leadId, userId: input.userId,
      metadata: { inboxMessageId: row.id, from: mailbox.fromAddress, origin: input.origin },
    },
  });
  const lead = await prisma.lead.findUnique({ where: { id: input.leadId }, select: { status: true } });
  await prisma.lead.update({
    where: { id: input.leadId },
    data: {
      lastContactAt: new Date(),
      ...(lead?.status === "NEW" ? { status: "CONTACTED" as const } : {}),
      ...(input.origin === "CRM_PROPOSAL" && lead && ["NEW", "CONTACTED", "REPLIED", "INTERESTED", "BOOKED_CALL"].includes(lead.status) ? { status: "NEGOTIATION" as const } : {}),
    },
  }).catch(() => {});
  return { id: row.id, from: mailbox.fromAddress, savedToSent: sent.savedToSent ?? null };
}
