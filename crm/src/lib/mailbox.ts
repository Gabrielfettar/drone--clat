import crypto from "node:crypto";
import type { OutreachAccount } from "@prisma/client";

export interface SmtpConfig {
  host: string;
  port: number;
  secure: boolean;
  user: string;
  pass: string;
  fromName?: string;
  fromAddress: string;
}

export interface ImapConfig {
  host: string;
  port: number;
  secure: boolean;
  user: string;
  pass: string;
}

export interface MailboxConfig {
  provider?: string;
  host: string;
  port: number;
  secure: boolean;
  user: string;
  pass: string;
  fromName: string;
  fromAddress: string;
  imapHost: string;
  imapPort: number;
  imapSecure: boolean;
  imapUser: string;
  imapPass: string;
  signature: string;
}

const SECRET_KEYS = ["pass", "imapPass"] as const;
const PREFIX = "enc:v1:";

function key() {
  const secret = process.env.OUTREACH_ENCRYPTION_KEY || process.env.AUTH_SECRET || "";
  return secret ? crypto.createHash("sha256").update(`${secret}:outreach-mailbox`).digest() : null;
}

export function encryptSecret(value: string): string {
  const k = key();
  if (!value || !k) return value;
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", k, iv);
  const data = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return PREFIX + Buffer.concat([iv, cipher.getAuthTag(), data]).toString("base64");
}

export function decryptSecret(value: unknown): string {
  if (typeof value !== "string" || !value) return "";
  if (!value.startsWith(PREFIX)) return value;
  const k = key();
  if (!k) return "";
  try {
    const raw = Buffer.from(value.slice(PREFIX.length), "base64");
    const decipher = crypto.createDecipheriv("aes-256-gcm", k, raw.subarray(0, 12));
    decipher.setAuthTag(raw.subarray(12, 28));
    return Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString("utf8");
  } catch {
    return "";
  }
}

const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");

export function readMailbox(account: Pick<OutreachAccount, "config" | "name">): MailboxConfig {
  const c = (account.config ?? {}) as Record<string, unknown>;
  const port = Number(c.port) || 587;
  const user = str(c.user);
  const pass = decryptSecret(c.pass);
  return {
    provider: str(c.provider) || undefined,
    host: str(c.host),
    port,
    secure: c.secure === undefined ? port === 465 : Boolean(c.secure),
    user,
    pass,
    fromName: str(c.fromName) || account.name,
    fromAddress: str(c.fromAddress) || user,
    imapHost: str(c.imapHost),
    imapPort: Number(c.imapPort) || 993,
    imapSecure: c.imapSecure === undefined ? true : Boolean(c.imapSecure),
    imapUser: str(c.imapUser) || user,
    imapPass: decryptSecret(c.imapPass) || pass,
    signature: typeof c.signature === "string" ? c.signature : "",
  };
}

export function smtpConfig(m: MailboxConfig): SmtpConfig {
  return { host: m.host, port: m.port, secure: m.secure, user: m.user, pass: m.pass, fromName: m.fromName, fromAddress: m.fromAddress };
}

export function imapConfig(m: MailboxConfig): ImapConfig | null {
  if (!m.imapHost || !m.imapUser || !m.imapPass) return null;
  return { host: m.imapHost, port: m.imapPort, secure: m.imapSecure, user: m.imapUser, pass: m.imapPass };
}

/** Merge a config coming from the browser with the stored one: blank secrets keep the stored value. */
export function mergeConfigForSave(stored: unknown, incoming: Record<string, unknown> | undefined) {
  const prev = (stored ?? {}) as Record<string, unknown>;
  const next: Record<string, unknown> = { ...prev, ...(incoming ?? {}) };
  for (const k of SECRET_KEYS) {
    const value = incoming?.[k];
    next[k] = typeof value === "string" && value.length > 0 ? encryptSecret(value) : prev[k] ?? "";
  }
  delete next.hasPass;
  delete next.hasImapPass;
  return next;
}

/** Account as returned to the browser: never expose passwords. */
export function publicAccount<T extends OutreachAccount>(account: T): Omit<T, "config"> & { config: Record<string, unknown> & { hasPass: boolean; hasImapPass: boolean } } {
  const c: Record<string, unknown> = { ...((account.config ?? {}) as Record<string, unknown>) };
  const hasPass = Boolean(c.pass);
  const hasImapPass = Boolean(c.imapPass);
  for (const k of SECRET_KEYS) c[k] = "";
  return { ...account, config: { ...c, hasPass, hasImapPass } };
}
