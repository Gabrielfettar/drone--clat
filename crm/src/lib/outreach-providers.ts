import nodemailer from "nodemailer";
import MailComposer from "nodemailer/lib/mail-composer";
import { prisma } from "@/lib/db";
import { smtpFailureKind } from "@/lib/email-signals";
import { imapConfig, readMailbox, smtpConfig, type SmtpConfig } from "@/lib/mailbox";
import { appendToSent, imapErrorMessage } from "@/lib/imap";
import type { OutreachAccount } from "@prisma/client";

export type { SmtpConfig };

export function buildSmtpTransporter(config: SmtpConfig) {
  return nodemailer.createTransport({
    host: config.host,
    port: Number(config.port) || 587,
    secure: Boolean(config.secure),
    auth: { user: config.user, pass: config.pass },
    connectionTimeout: 20_000,
    greetingTimeout: 20_000,
    socketTimeout: 30_000,
  });
}

export function smtpErrorMessage(e: unknown) {
  const err = e as { code?: string; responseCode?: number; response?: string; message?: string };
  if (err?.code === "EAUTH" || err?.responseCode === 535) return "Identifiant ou mot de passe SMTP refusé";
  if (err?.code === "EDNS" || err?.code === "ENOTFOUND") return "Serveur SMTP introuvable";
  const detail = (err?.message || "").slice(0, 120);
  if (/greeting never received/i.test(detail)) return `Le serveur ne répond pas sur ce port sans SSL : active « SSL/TLS direct » pour le port 465 (${detail})`;
  if (/wrong version number|ssl3_get_record|tls_validate_record/i.test(detail)) return `SSL activé sur un port STARTTLS : désactive « SSL/TLS direct » pour le port 587 (${detail})`;
  if (err?.code === "ETIMEDOUT" || err?.code === "ECONNECTION" || err?.code === "ESOCKET") {
    const hint = process.env.RAILWAY_PROJECT_ID
      ? "vérifie le serveur et le port (465 ou 587) ; sinon le réseau Railway bloque le SMTP (offre Pro requise, puis redéploiement)"
      : "vérifie le serveur, le port (465 ou 587) et le pare-feu";
    return `Connexion SMTP impossible — ${hint} (${detail || err.code})`;
  }
  return (err?.response || err?.message || "Erreur SMTP").slice(0, 300);
}

export async function testSmtp(config: SmtpConfig): Promise<{ ok: boolean; error?: string }> {
  if (!config.host || !config.user || !config.pass) return { ok: false, error: "Serveur, identifiant et mot de passe SMTP requis" };
  try {
    await buildSmtpTransporter(config).verify();
    return { ok: true };
  } catch (e) {
    return { ok: false, error: smtpErrorMessage(e) };
  }
}

const escapeHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export interface OutgoingMail {
  to: string;
  subject: string;
  text: string;
  html?: string;
  inReplyTo?: string;
  references?: string;
  trackingUrl?: string;
  attachments?: { filename: string; content: Buffer; contentType?: string }[];
}

export type SendResult = { ok: boolean; messageId?: string; acceptedAt?: Date; failureKind?: "REJECTED" | "TECHNICAL"; error?: string; accepted?: string[]; rejected?: string[]; savedToSent?: string | null; sentCopyError?: string };

export async function sendFromAccount(account: OutreachAccount, mail: OutgoingMail, opts: { saveToSent?: boolean } = {}): Promise<SendResult> {
  const mailbox = readMailbox(account);
  const config = smtpConfig(mailbox);
  if (!config.host || !config.fromAddress || !config.pass) return { ok: false, error: "Boîte mail incomplète (serveur, adresse ou mot de passe manquant)" };
  const html = mail.html ?? `<div style="font-family:Arial,sans-serif;font-size:14px;line-height:1.5">${escapeHtml(mail.text).replace(/\n/g, "<br/>")}</div>`;
  const pixel = mail.trackingUrl ? `<img src="${mail.trackingUrl.replace(/&/g, "&amp;").replace(/"/g, "&quot;")}" width="1" height="1" alt="" />` : "";
  // Build the MIME message once: the same bytes go to SMTP and to the IMAP "Sent" folder
  const node = new MailComposer({
    from: { name: config.fromName || account.name, address: config.fromAddress },
    to: mail.to,
    subject: mail.subject,
    text: mail.text,
    html: html.includes("</body>") ? html.replace("</body>", `${pixel}</body>`) : html + pixel,
    ...(mail.inReplyTo ? { inReplyTo: mail.inReplyTo, references: mail.references ?? mail.inReplyTo } : {}),
    ...(mail.attachments?.length ? { attachments: mail.attachments } : {}),
  }).compile();
  const messageId = node.messageId();
  let raw: Buffer;
  let info: { accepted?: unknown[]; rejected?: unknown[] };
  try {
    raw = await node.build();
    info = await buildSmtpTransporter(config).sendMail({ envelope: { from: config.fromAddress, to: [mail.to] }, raw });
  } catch (e) {
    return { ok: false, error: smtpErrorMessage(e), failureKind: smtpFailureKind(e) };
  }
  const accepted = (info.accepted ?? []).map(String);
  const rejected = (info.rejected ?? []).map(String);
  if (!accepted.length) return { ok: false, messageId, accepted, rejected, failureKind: "REJECTED", error: `Destinataire refusé par le serveur SMTP : ${rejected.join(", ") || mail.to}` };

  const result: SendResult = { ok: true, messageId, acceptedAt: new Date(), accepted, rejected, savedToSent: null };
  const imap = imapConfig(mailbox);
  if (opts.saveToSent !== false && imap) {
    try {
      result.savedToSent = await appendToSent(imap, raw);
    } catch (e) {
      result.sentCopyError = imapErrorMessage(e); // delivery succeeded; only the copy failed
      console.error("[smtp] copy to Sent failed", result.sentCopyError);
    }
  }
  return result;
}

export async function createCallTask(opts: { leadId: string; ownerId: string; title: string; script: string; phone?: string | null }) {
  await prisma.task.create({
    data: {
      title: opts.title,
      description: `${opts.phone ? `Téléphone : ${opts.phone}\n\n` : ""}${opts.script}`,
      dueAt: new Date(),
      leadId: opts.leadId,
      ownerId: opts.ownerId,
      priority: "HIGH",
    },
  });
}

export async function createLinkedInTask(opts: { leadId: string; ownerId: string; profileUrl: string; body: string }) {
  await prisma.task.create({
    data: {
      title: "Envoyer message LinkedIn",
      description: `Profil : ${opts.profileUrl}\n\n${opts.body}`,
      dueAt: new Date(Date.now() + 1000 * 60 * 60 * 24),
      leadId: opts.leadId,
      ownerId: opts.ownerId,
      priority: "MEDIUM",
    },
  });
}
