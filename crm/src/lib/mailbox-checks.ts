import crypto from "node:crypto";
import { prisma } from "@/lib/db";
import { findBySubject, imapErrorMessage, testImap } from "@/lib/imap";
import { imapConfig, readMailbox, smtpConfig } from "@/lib/mailbox";
import { sendFromAccount, testSmtp } from "@/lib/outreach-providers";
import type { OutreachAccount } from "@prisma/client";

export async function checkAccount(account: OutreachAccount) {
  const mailbox = readMailbox(account);
  const imap = imapConfig(mailbox);
  const [smtp, imapResult] = await Promise.all([
    testSmtp(smtpConfig(mailbox)),
    imap ? testImap(imap) : Promise.resolve({ ok: false, error: "IMAP non configuré" } as { ok: boolean; error?: string; messages?: number }),
  ]);
  const now = new Date();
  await prisma.outreachAccount.update({
    where: { id: account.id },
    data: {
      smtpStatus: smtp.ok ? "OK" : "ERROR", smtpError: smtp.error ?? null, smtpCheckedAt: now,
      imapStatus: imap ? (imapResult.ok ? "OK" : "ERROR") : null, imapError: imap ? imapResult.error ?? null : null, imapCheckedAt: imap ? now : null,
    },
  });
  return { smtp, imap: imapResult };
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Sends a test email. Without `to`, the mailbox writes to itself and waits for the
 * message to show up over IMAP, which proves both sending and receiving work.
 */
export async function sendTestEmail(account: OutreachAccount, to?: string) {
  const mailbox = readMailbox(account);
  const token = crypto.randomBytes(4).toString("hex").toUpperCase();
  const recipient = to?.trim() || mailbox.fromAddress;
  const sentAt = Date.now();
  const sent = await sendFromAccount(account, {
    to: recipient,
    subject: `[Test CRM Drone Éclat] ${token}`,
    text: `Bonjour,\n\nCeci est un email de test envoyé depuis le CRM Drone Éclat avec la boîte « ${account.name} » (${mailbox.fromAddress}).\n\nSi vous le recevez, l’envoi fonctionne.\n\nRéférence : ${token}`,
  });
  await prisma.outreachAccount.update({
    where: { id: account.id },
    data: { smtpStatus: sent.ok ? "OK" : "ERROR", smtpError: sent.error ?? null, smtpCheckedAt: new Date() },
  });
  if (!sent.ok) return { sent: false, error: sent.error, recipient, token };

  const imap = imapConfig(mailbox);
  if (to?.trim() || !imap) return { sent: true, recipient, token, received: null as null | "INBOX" | "SPAM" };

  let received: "INBOX" | "SPAM" | null = null;
  let imapError: string | undefined;
  for (let attempt = 0; attempt < 8 && !received; attempt++) {
    await sleep(attempt === 0 ? 2000 : 3500);
    try {
      received = await findBySubject(imap, token);
    } catch (e) {
      imapError = imapErrorMessage(e);
      break;
    }
  }
  await prisma.outreachAccount.update({
    where: { id: account.id },
    data: { imapStatus: imapError ? "ERROR" : "OK", imapError: imapError ?? null, imapCheckedAt: new Date() },
  });
  return { sent: true, recipient, token, received, imapError, seconds: Math.round((Date.now() - sentAt) / 1000) };
}
