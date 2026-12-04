import { simpleParser } from "mailparser";
import { prisma } from "@/lib/db";
import { fetchInbox, fetchInboxByUids, imapErrorMessage, type RawInboxMessage } from "@/lib/imap";
import { imapConfig, readMailbox } from "@/lib/mailbox";
import { isOptOutReply, OPT_OUT_TAG, replyHead } from "@/lib/outreach";
import { incomingEmailSignals } from "@/lib/email-signals";
import { processDeliveryReports } from "@/lib/email-delivery";
import { linkOrphanMessages, syncSentFolder } from "@/lib/mail-history";
import type { OutreachAccount } from "@prisma/client";

const isWarmupSubject = (subject: string) => subject.toUpperCase().includes("[WARMUP]");

// Received files are kept so agents can read questionnaires, attestations and client documents.
const MAX_SOURCE = 20 * 1024 * 1024;
const MAX_ATTACHMENT = 10 * 1024 * 1024;
type ParsedAttachment = { filename: string; contentType: string; size: number; content: Buffer };

function parsedAttachments(parsed: Awaited<ReturnType<typeof simpleParser>>) {
  return (parsed.attachments ?? [])
    .filter((a) => !(a.contentDisposition === "inline" && a.contentType.startsWith("image/")))
    .filter((a) => a.content?.length && a.size <= MAX_ATTACHMENT)
    .map((a) => ({ filename: a.filename || "piece-jointe", contentType: a.contentType || "application/octet-stream", size: a.size, content: a.content }));
}

async function toRow(account: OutreachAccount, raw: RawInboxMessage) {
  const env = raw.envelope ?? {};
  let text = "";
  const attachments: ParsedAttachment[] = [];
  const signalSource = raw.source?.subarray(0, 262144).toString("utf8") ?? "";
  let signals = incomingEmailSignals(signalSource);
  if (raw.source) {
    try {
      const parsed = await simpleParser(raw.source);
      signals = incomingEmailSignals(signalSource, (parsed.attachments ?? []).filter((part) => /^(message\/delivery-status|message\/rfc822|text\/rfc822-headers)/i.test(part.contentType)).map((part) => ({ contentType: part.contentType, content: part.content.subarray(0, 262144).toString("utf8") })));
      text = (parsed.text || (typeof parsed.html === "string" ? parsed.html.replace(/<[^>]+>/g, " ") : "")).trim();
      attachments.push(...parsedAttachments(parsed));
    } catch {
      text = "";
    }
  }
  const from = env.from?.[0];
  const subject = env.subject || "(sans objet)";
  return {
    accountId: account.id,
    ownerId: account.ownerId,
    direction: "IN",
    uid: raw.uid,
    messageId: env.messageId || null,
    inReplyTo: env.inReplyTo || null,
    fromName: from?.name || null,
    fromEmail: (from?.address || "inconnu").toLowerCase(),
    toEmail: env.to?.map((t) => t.address).filter(Boolean).join(", ") || null,
    subject,
    text: text.slice(0, 50_000),
    snippet: replyHead(text).replace(/\s+/g, " ").slice(0, 200),
    receivedAt: raw.internalDate ? new Date(raw.internalDate) : env.date ? new Date(env.date) : new Date(),
    isWarmup: isWarmupSubject(subject),
    isAutomated: signals.automatic,
    deliverySignals: signals.deliveryReport ? signals.deliveries : undefined,
    references: signals.references,
    attachmentsCheckedAt: raw.source ? new Date() : null,
    attachments,
  };
}

/** Links an incoming email to a prospect and stops its active campaigns. */
async function handleProspectReply(row: Omit<Awaited<ReturnType<typeof toRow>>, "attachments" | "references">, inboxId: string, references: string[]) {
  // The same address can exist on several prospect records (duplicates, other salespeople).
  const leads = await prisma.lead.findMany({
    where: { email: { equals: row.fromEmail, mode: "insensitive" } },
    select: { id: true, status: true, tags: true, ownerId: true },
    take: 20,
  });
  if (!leads.length) return;

  const optOut = isOptOutReply(row.text);
  const referenceIds = [...new Set([row.inReplyTo, ...references].filter((value): value is string => Boolean(value)))];
  const threadMessages = referenceIds.length ? await prisma.outreachMessage.findMany({ where: { accountId: row.accountId, externalId: { in: referenceIds }, channel: "EMAIL", sentAt: { lte: row.receivedAt }, enrollment: { ownerId: row.ownerId, leadId: { in: leads.map((lead) => lead.id) } } }, select: { id: true, enrollmentId: true, externalId: true, enrollment: { select: { leadId: true } } }, orderBy: { sentAt: "desc" }, take: 30 }) : [];
  const threadMessage = threadMessages.find((message) => message.externalId === row.inReplyTo) ?? threadMessages[0];
  const enrollments = await prisma.sequenceEnrollment.findMany({
    where: { leadId: { in: leads.map((l) => l.id) }, ownerId: row.ownerId, status: { in: ["ACTIVE", "PAUSED", "COMPLETED"] }, createdAt: { lte: row.receivedAt } },
    orderBy: { updatedAt: "desc" },
    select: { id: true, leadId: true, currentStep: true, status: true, sequence: { select: { steps: true } } },
  });
  const lead = leads.find((l) => l.id === threadMessage?.enrollment.leadId) ?? leads.find((l) => l.id === enrollments[0]?.leadId) ?? leads.find((l) => l.ownerId === row.ownerId) ?? leads[0];
  await prisma.inboxMessage.update({ where: { id: inboxId }, data: { leadId: lead.id } });
  if (optOut) {
    for (const l of leads.filter((x) => x.id !== lead.id && !x.tags.includes(OPT_OUT_TAG))) {
      await prisma.lead.update({ where: { id: l.id }, data: { tags: { push: OPT_OUT_TAG } } });
    }
  }
  if (enrollments.length) {
    const ids = enrollments.map((e) => e.id);
    for (const enrollment of enrollments) {
      const steps = enrollment.sequence.steps as { condition?: string }[];
      const hasReplyPath = (!referenceIds.length || threadMessage?.enrollmentId === enrollment.id) && steps.slice(enrollment.currentStep).some((step) => step.condition === "REPLIED");
      if (optOut || !hasReplyPath) {
        await prisma.sequenceEnrollment.updateMany({ where: { id: enrollment.id, status: { in: ["ACTIVE", "PAUSED", "COMPLETED"] } }, data: { status: optOut ? "OPTED_OUT" : "REPLIED", scheduledAt: null } });
      }
    }
    for (const enrollmentId of ids) {
      if (referenceIds.length && threadMessage?.enrollmentId !== enrollmentId) continue;
      const where = { enrollmentId, channel: "EMAIL" as const, sentAt: { lte: row.receivedAt }, status: { in: ["SENT", "REPLIED", "DELIVERED"] } };
      const message = await prisma.outreachMessage.findFirst({ where: { ...where, ...(threadMessage ? { id: threadMessage.id } : {}) }, orderBy: { sentAt: "desc" } });
      if (message) await prisma.outreachMessage.update({ where: { id: message.id }, data: { status: "REPLIED", repliedAt: message.repliedAt ?? row.receivedAt, replyEvidence: optOut ? "OPT_OUT" : threadMessage ? "THREAD" : message.replyEvidence === "THREAD" ? "THREAD" : "ADDRESS" } });
    }
  }

  await prisma.lead.update({
    where: { id: lead.id },
    data: {
      lastContactAt: row.receivedAt,
      ...(["NEW", "CONTACTED"].includes(lead.status) ? { status: "REPLIED" as const } : {}),
      ...(optOut && !lead.tags.includes(OPT_OUT_TAG) ? { tags: { push: OPT_OUT_TAG } } : {}),
    },
  });
  await prisma.activity.create({
    data: {
      type: "CAMPAIGN_REPLY",
      title: optOut ? "Désinscription (réponse STOP)" : "Réponse email reçue",
      description: `${row.subject}\n\n${row.snippet ?? ""}`.slice(0, 1000),
      leadId: lead.id,
      userId: row.ownerId,
      metadata: { inboxMessageId: inboxId, stoppedEnrollments: enrollments.length },
    },
  });
}

/**
 * Re-downloads the IMAP source of historical prospect messages that were synced
 * before attachments were stored, so generation can read their questionnaires.
 */
export async function ensureLeadAttachments(leadId: string, opts: { maxMessages?: number } = {}) {
  const messages = await prisma.inboxMessage.findMany({
    where: {
      leadId, direction: "IN", isWarmup: false, uid: { not: null }, attachmentsCheckedAt: null,
      attachments: { none: {} },
    },
    orderBy: { receivedAt: "desc" }, take: opts.maxMessages ?? 30,
    select: { id: true, uid: true, subject: true, accountId: true, text: true },
  });
  const byAccount = new Map<string, typeof messages>();
  for (const m of messages) {
    const list = byAccount.get(m.accountId) ?? [];
    list.push(m);
    byAccount.set(m.accountId, list);
  }
  let stored = 0;
  for (const [accountId, rows] of byAccount) {
    const account = await prisma.outreachAccount.findUnique({ where: { id: accountId } });
    const imap = account ? imapConfig(readMailbox(account)) : null;
    if (!account || !imap) continue;
    try {
      const fetched = await fetchInboxByUids(imap, rows.map((r) => r.uid!).filter(Boolean), { maxSource: MAX_SOURCE });
      const byUid = new Map(fetched.map((m) => [m.uid, m]));
      for (const row of rows) {
        const raw = row.uid ? byUid.get(row.uid) : null;
        try {
          const parsed = raw?.source ? await simpleParser(raw.source) : null;
          const attachments = parsed ? parsedAttachments(parsed) : [];
          const text = parsed ? (parsed.text || (typeof parsed.html === "string" ? parsed.html.replace(/<[^>]+>/g, " ") : "")).trim() : "";
          await prisma.inboxMessage.update({
            where: { id: row.id },
            data: {
              attachmentsCheckedAt: new Date(),
              ...(text.length > (row.text?.length ?? 0) ? { text: text.slice(0, 50_000), snippet: replyHead(text).replace(/\s+/g, " ").slice(0, 200) } : {}),
            },
          });
          if (attachments.length) {
            await prisma.mailAttachment.createMany({ data: attachments.map((a) => ({ messageId: row.id, ...a })) });
            stored += attachments.length;
          }
        } catch {
          await prisma.inboxMessage.update({ where: { id: row.id }, data: { attachmentsCheckedAt: new Date() } }).catch(() => {});
        }
      }
    } catch {
      // The next generation can retry if the mailbox is temporarily unreachable.
    }
  }
  return stored;
}

export async function syncAccountInbox(account: OutreachAccount): Promise<{ accountId: string; fetched: number; error?: string }> {
  const imap = imapConfig(readMailbox(account));
  if (!imap) return { accountId: account.id, fetched: 0, error: "IMAP non configuré" };
  try {
    const result = await fetchInbox(imap, { uidValidity: account.imapUidValidity, lastUid: account.imapLastUid }, { maxSource: MAX_SOURCE });
    // Emails between CRM mailboxes (warm-up network, tests) are never prospect replies.
    const ownAddresses = new Set(
      (await prisma.outreachAccount.findMany({ select: { config: true, name: true } }))
        .map((a) => readMailbox(a as OutreachAccount).fromAddress.toLowerCase()),
    );
    const ids = result.messages.map((m) => m.envelope?.messageId).filter((v): v is string => Boolean(v));
    const warmupIds = new Set(
      ids.length ? (await prisma.warmupMessage.findMany({ where: { messageId: { in: ids } }, select: { messageId: true } })).map((w) => w.messageId) : [],
    );
    let fetched = 0;
    for (const raw of result.messages) {
      const { attachments, references, ...row } = await toRow(account, raw);
      if (row.messageId && warmupIds.has(row.messageId)) row.isWarmup = true;
      const created = await prisma.inboxMessage.create({ data: row }).catch(() => null);
      if (!created) continue;
      fetched += 1;
      if (attachments.length && !row.isWarmup) {
        await prisma.mailAttachment.createMany({ data: attachments.map((a) => ({ messageId: created.id, ...a })) }).catch((e) => console.error("[inbox] attachments", e));
      }
      if (!row.isWarmup && (!row.isAutomated || isOptOutReply(row.text)) && !ownAddresses.has(row.fromEmail)) await handleProspectReply(row, created.id, references);
    }
    await processDeliveryReports(account).catch(() => console.error("[inbox] delivery report processing failed"));
    // Mails écrits hors du CRM (webmail, téléphone) : relus dans « Envoyés » pour l'historique des fiches
    await syncSentFolder(account, ownAddresses).catch((e) => console.error("[inbox] sent folder", e instanceof Error ? e.message : e));
    await prisma.outreachAccount.update({
      where: { id: account.id },
      data: { imapUidValidity: result.uidValidity, imapLastUid: result.lastUid, lastSyncAt: new Date(), imapStatus: "OK", imapError: null, imapCheckedAt: new Date() },
    });
    return { accountId: account.id, fetched };
  } catch (e) {
    const error = imapErrorMessage(e);
    await prisma.outreachAccount.update({ where: { id: account.id }, data: { imapStatus: "ERROR", imapError: error, imapCheckedAt: new Date() } });
    return { accountId: account.id, fetched: 0, error };
  }
}

export async function syncInboxes(ownerId?: string) {
  const accounts = await prisma.outreachAccount.findMany({ where: { channel: "EMAIL", active: true, ...(ownerId ? { ownerId } : {}) } });
  const results = [];
  for (const account of accounts) {
    if (imapConfig(readMailbox(account))) results.push(await syncAccountInbox(account));
  }
  if (!ownerId) await linkOrphanMessages().catch((e) => console.error("[inbox] orphan linking", e instanceof Error ? e.message : e));
  return results;
}
