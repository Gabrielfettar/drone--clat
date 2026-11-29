import crypto from "node:crypto";
import { prisma } from "@/lib/db";
import { buildSmtpTransporter, smtpErrorMessage } from "@/lib/outreach-providers";
import { imapErrorMessage, processWarmupMessages } from "@/lib/imap";
import { imapConfig, readMailbox, smtpConfig } from "@/lib/mailbox";
import { sameDay, startOfDay } from "@/lib/date";
import { warmupMessage, warmupReply } from "@/lib/warmup-content";
import {
  WARMUP_WINDOW, daysSince, domainOf, healthFromCounts, pacedAllowance, warmupTargetNow, windowProgress, type MailboxHealth,
} from "@/lib/warmup-plan";
import type { OutreachAccount, WarmupMessage } from "@prisma/client";

const HOUR = 3_600_000;
const MAX_PER_PAIR_PER_DAY = 5;
const MAX_NEW_PER_TICK = 2;

/** Mailboxes taking part in the warm-up network: active, warm-up enabled, sending not in error, IMAP configured. */
export async function warmupPool() {
  const accounts = await prisma.outreachAccount.findMany({
    where: { channel: "EMAIL", kind: "OUTREACH", active: true, warmupMode: true, OR: [{ smtpStatus: null }, { smtpStatus: "OK" }] },
    orderBy: { createdAt: "asc" },
  });
  return accounts.filter((a) => {
    const m = readMailbox(a);
    return m.host && m.pass && m.fromAddress && imapConfig(m);
  });
}

async function resetWarmupCounter(account: OutreachAccount, now: Date) {
  if (account.warmupSentResetAt && sameDay(account.warmupSentResetAt, now)) return;
  await prisma.outreachAccount.update({ where: { id: account.id }, data: { warmupSentToday: 0, warmupSentResetAt: now } });
  account.warmupSentToday = 0;
}

async function sendWarmup(from: OutreachAccount, to: OutreachAccount, opts: { depth: number; subject: string; body: string; inReplyTo?: string | null }) {
  const sender = readMailbox(from);
  const recipient = readMailbox(to);
  const messageId = `<${crypto.randomUUID()}@${domainOf(sender.fromAddress) || "localhost"}>`;
  await buildSmtpTransporter(smtpConfig(sender)).sendMail({
    from: { name: sender.fromName || from.name, address: sender.fromAddress },
    to: { name: recipient.fromName || to.name, address: recipient.fromAddress },
    subject: opts.subject,
    text: opts.body,
    messageId,
    ...(opts.inReplyTo ? { inReplyTo: opts.inReplyTo, references: opts.inReplyTo } : {}),
  });
  await prisma.warmupMessage.create({
    data: {
      userId: from.ownerId,
      fromAccountId: from.id,
      toAccountId: to.id,
      fromEmail: sender.fromAddress,
      toEmail: recipient.fromAddress,
      subject: opts.subject,
      messageId,
      inReplyTo: opts.inReplyTo ?? null,
      direction: opts.depth ? "REPLY" : "OUTBOUND",
      depth: opts.depth,
    },
  });
  await prisma.outreachAccount.update({ where: { id: from.id }, data: { warmupSentToday: { increment: 1 } } });
  from.warmupSentToday += 1;
}

/** Prefers partners on another domain, then the ones that received the least from this sender today. */
function choosePartner(sender: OutreachAccount, pool: OutreachAccount[], pairs: Map<string, number>) {
  const senderDomain = domainOf(readMailbox(sender).fromAddress);
  const candidates = pool
    .filter((p) => p.id !== sender.id && (pairs.get(`${sender.id}>${p.id}`) ?? 0) < MAX_PER_PAIR_PER_DAY)
    .map((p) => ({ p, sameDomain: domainOf(readMailbox(p).fromAddress) === senderDomain ? 1 : 0, count: pairs.get(`${sender.id}>${p.id}`) ?? 0, r: Math.random() }))
    .sort((a, b) => a.sameDomain - b.sameDomain || a.count - b.count || a.r - b.r);
  return candidates[0]?.p ?? null;
}

const replyChance = (depth: number) => (depth === 0 ? 0.5 : depth === 1 ? 0.25 : 0);

/**
 * One scheduler tick (every ~10 minutes):
 * 1. recipients read their warm-up emails, rescue them from spam and file them;
 * 2. due replies are sent, keeping conversations alive;
 * 3. new conversations are started, spread over the day according to each mailbox's target.
 */
export async function runWarmupTick(now = new Date()) {
  const result = { pool: 0, processed: 0, rescued: 0, missing: 0, replies: 0, sent: 0, errors: [] as string[] };
  const pool = await warmupPool();
  result.pool = pool.length;
  if (!pool.length) return result;
  const byId = new Map(pool.map((a) => [a.id, a]));
  for (const a of pool) await resetWarmupCounter(a, now);

  // 1. Recipient side
  for (const account of pool) {
    const pending = await prisma.warmupMessage.findMany({
      where: { toAccountId: account.id, processedAt: null, messageId: { not: null }, createdAt: { gte: new Date(now.getTime() - 72 * HOUR) } },
      take: 60,
    });
    if (!pending.length) continue;
    let found: Record<string, "INBOX" | "SPAM">;
    try {
      found = await processWarmupMessages(imapConfig(readMailbox(account))!, pending.map((p) => p.messageId!));
    } catch (e) {
      result.errors.push(`${readMailbox(account).fromAddress} (IMAP) : ${imapErrorMessage(e)}`);
      continue;
    }
    for (const msg of pending) {
      const landedIn = found[msg.messageId!];
      if (landedIn) {
        const reply = Math.random() < replyChance(msg.depth);
        await prisma.warmupMessage.update({
          where: { id: msg.id },
          data: { landedIn, processedAt: now, replyDueAt: reply ? new Date(now.getTime() + (20 + Math.random() * 160) * 60_000) : null },
        });
        result.processed += 1;
        if (landedIn === "SPAM") result.rescued += 1;
      } else if (msg.createdAt.getTime() < now.getTime() - 24 * HOUR) {
        await prisma.warmupMessage.update({ where: { id: msg.id }, data: { landedIn: "MISSING", processedAt: now } });
        result.missing += 1;
      }
    }
  }

  const progress = windowProgress(WARMUP_WINDOW, now);
  if (progress < 0) return result;

  // 2. Replies
  const due = await prisma.warmupMessage.findMany({
    where: { replyDueAt: { lte: now }, repliedAt: null, toAccountId: { in: [...byId.keys()] }, fromAccountId: { in: [...byId.keys()] } },
    take: 40,
  });
  for (const msg of due) {
    const replier = byId.get(msg.toAccountId!)!;
    const original = byId.get(msg.fromAccountId!)!;
    const content = warmupReply(readMailbox(replier).fromName || replier.name, { subject: msg.subject });
    try {
      await sendWarmup(replier, original, { depth: msg.depth + 1, ...content, inReplyTo: msg.messageId });
      await prisma.warmupMessage.update({ where: { id: msg.id }, data: { repliedAt: now } });
      result.replies += 1;
    } catch (e) {
      await prisma.warmupMessage.update({ where: { id: msg.id }, data: { replyDueAt: null } });
      result.errors.push(`${readMailbox(replier).fromAddress} (SMTP) : ${smtpErrorMessage(e)}`);
    }
  }

  // 3. New conversations, paced over the day
  if (pool.length < 2) return result;
  const today = await prisma.warmupMessage.groupBy({
    by: ["fromAccountId", "toAccountId"],
    where: { createdAt: { gte: startOfDay(now) }, fromAccountId: { in: [...byId.keys()] } },
    _count: true,
  });
  const pairs = new Map(today.map((t) => [`${t.fromAccountId}>${t.toAccountId}`, t._count]));
  for (const sender of pool) {
    const target = warmupTargetNow(daysSince(sender.warmupStartedAt ?? sender.createdAt, now), pool.length, now);
    const toSend = Math.min(MAX_NEW_PER_TICK, pacedAllowance(target, progress) - sender.warmupSentToday);
    for (let i = 0; i < toSend; i++) {
      const partner = choosePartner(sender, pool, pairs);
      if (!partner) break;
      const content = warmupMessage(readMailbox(sender).fromName || sender.name);
      try {
        await sendWarmup(sender, partner, { depth: 0, ...content });
        const key = `${sender.id}>${partner.id}`;
        pairs.set(key, (pairs.get(key) ?? 0) + 1);
        result.sent += 1;
      } catch (e) {
        result.errors.push(`${readMailbox(sender).fromAddress} (SMTP) : ${smtpErrorMessage(e)}`);
        break;
      }
    }
  }
  return result;
}

/** Inbox placement of each mailbox's warm-up emails over the last 14 days. */
export async function mailboxHealth(accountIds: string[], now = new Date()): Promise<Record<string, MailboxHealth>> {
  if (!accountIds.length) return {};
  const rows = await prisma.warmupMessage.groupBy({
    by: ["fromAccountId", "landedIn"],
    where: { fromAccountId: { in: accountIds }, landedIn: { not: null }, processedAt: { gte: new Date(now.getTime() - 14 * 24 * HOUR) } },
    _count: true,
  });
  const count = (id: string, landed: string) => rows.find((r) => r.fromAccountId === id && r.landedIn === landed)?._count ?? 0;
  return Object.fromEntries(accountIds.map((id) => [id, healthFromCounts(count(id, "INBOX"), count(id, "SPAM"), count(id, "MISSING"))]));
}

export type { WarmupMessage };
