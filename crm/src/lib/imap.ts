import { ImapFlow } from "imapflow";
import type { ImapConfig } from "@/lib/mailbox";

export type { ImapConfig };

export async function withImap<T>(config: ImapConfig, fn: (client: ImapFlow) => Promise<T>): Promise<T> {
  const client = new ImapFlow({
    host: config.host,
    port: Number(config.port) || 993,
    secure: Boolean(config.secure),
    auth: { user: config.user, pass: config.pass },
    logger: false,
    socketTimeout: 30_000,
  });
  await client.connect();
  try {
    return await fn(client);
  } finally {
    await client.logout().catch(() => client.close());
  }
}

export function imapErrorMessage(e: unknown) {
  const err = e as { responseText?: string; message?: string; authenticationFailed?: boolean; code?: string };
  if (err?.authenticationFailed) return "Identifiant ou mot de passe IMAP refusé";
  if (err?.code === "ENOTFOUND") return "Serveur IMAP introuvable";
  if (err?.code === "ECONNREFUSED" || err?.code === "ETIMEDOUT") return "Connexion IMAP impossible (port ou SSL incorrect ?)";
  return (err?.responseText || err?.message || "Erreur IMAP").slice(0, 300);
}

export async function testImap(config: ImapConfig): Promise<{ ok: boolean; error?: string; messages?: number }> {
  try {
    const messages = await withImap(config, async (client) => {
      const status = await client.status("INBOX", { messages: true });
      return status ? status.messages ?? 0 : 0;
    });
    return { ok: true, messages };
  } catch (e) {
    return { ok: false, error: imapErrorMessage(e) };
  }
}

const SENT_NAMES = /^(sent|sent items|sent messages|sent mail|envoy[ée]s|[ée]l[ée]ments envoy[ée]s|messages envoy[ée]s)$/i;

/**
 * SMTP only delivers: it never stores a copy in the "Sent" folder (Gmail aside).
 * Appending the exact raw message makes CRM-sent emails visible in Outlook /
 * webmail like any email sent by hand.
 */
export async function appendToSent(config: ImapConfig, raw: Buffer): Promise<string> {
  return withImap(config, async (client) => {
    const boxes = await client.list();
    const sent =
      boxes.find((b) => b.specialUse === "\\Sent") ??
      boxes.find((b) => SENT_NAMES.test(b.name)) ??
      boxes.find((b) => /sent|envoy/i.test(b.path));
    const path = sent?.path ?? "Sent";
    await client.append(path, raw, ["\\Seen"]);
    return path;
  });
}

/** Looks for a message whose subject contains `token`, in INBOX then in the spam folder. */
export async function findBySubject(config: ImapConfig, token: string): Promise<"INBOX" | "SPAM" | null> {
  return withImap(config, async (client) => {
    const search = async (path: string) => {
      const lock = await client.getMailboxLock(path, { readOnly: true });
      try {
        const uids = await client.search({ subject: token }, { uid: true });
        return Array.isArray(uids) && uids.length > 0;
      } finally {
        lock.release();
      }
    };
    if (await search("INBOX")) return "INBOX";
    const boxes = await client.list();
    const junk = boxes.find((box) => box.specialUse === "\\Junk") ?? boxes.find((box) => JUNK_NAMES.test(box.name));
    if (junk && (await search(junk.path))) return "SPAM";
    return null;
  });
}

export interface RawInboxMessage {
  uid: number;
  source?: Buffer;
  internalDate?: Date;
  envelope?: {
    subject?: string;
    messageId?: string;
    inReplyTo?: string;
    date?: Date;
    from?: { name?: string; address?: string }[];
    to?: { name?: string; address?: string }[];
  };
}

/** Fetches INBOX messages newer than `lastUid` (or the 50 most recent on first sync), without marking them as read. */
export async function fetchInbox(config: ImapConfig, state: { uidValidity?: string | null; lastUid?: number | null }, opts: { maxSource?: number } = {}) {
  return withImap(config, async (client) => {
    const lock = await client.getMailboxLock("INBOX", { readOnly: true });
    try {
      const box = client.mailbox;
      if (!box) return { uidValidity: null, lastUid: 0, messages: [] as RawInboxMessage[] };
      const uidValidity = String(box.uidValidity);
      const lastUid = state.uidValidity === uidValidity ? state.lastUid ?? 0 : 0;
      if (!box.exists) return { uidValidity, lastUid, messages: [] as RawInboxMessage[] };

      const range = lastUid ? `${lastUid + 1}:*` : `${Math.max(1, box.exists - 49)}:*`;
      const messages: RawInboxMessage[] = [];
      for await (const msg of client.fetch(
        range,
        { uid: true, envelope: true, internalDate: true, source: { maxLength: opts.maxSource ?? 262_144 } },
        { uid: Boolean(lastUid) },
      )) {
        if (msg.uid > lastUid) messages.push(msg as unknown as RawInboxMessage);
      }
      const newest = messages.reduce((max, m) => Math.max(max, m.uid), lastUid);
      return { uidValidity, lastUid: newest, messages };
    } finally {
      lock.release();
    }
  });
}

/** Re-reads specific INBOX messages by UID, mainly to recover attachments on old synced mail. */
export async function fetchInboxByUids(config: ImapConfig, uids: number[], opts: { maxSource?: number } = {}) {
  return withImap(config, async (client) => {
    const lock = await client.getMailboxLock("INBOX", { readOnly: true });
    try {
      const messages: RawInboxMessage[] = [];
      for (const uid of uids) {
        for await (const msg of client.fetch(`${uid}`, { uid: true, envelope: true, internalDate: true, source: { maxLength: opts.maxSource ?? 20 * 1024 * 1024 } }, { uid: true })) {
          messages.push(msg as unknown as RawInboxMessage);
        }
      }
      return messages;
    } finally {
      lock.release();
    }
  });
}

const JUNK_NAMES = /^(junk|spam|junk e-?mail|courrier ind[ée]sirable|ind[ée]sirables?|pourriel)$/i;
export const WARMUP_FOLDER = "Warmup";

/**
 * Recipient side of a warm-up conversation: finds the given messages, rescues them from spam,
 * marks them as read (sometimes important) and files them in a dedicated folder.
 * Returns where each message was found.
 */
export async function processWarmupMessages(config: ImapConfig, messageIds: string[]) {
  const found: Record<string, "INBOX" | "SPAM"> = {};
  if (!messageIds.length) return found;
  await withImap(config, async (client) => {
    const boxes = await client.list();
    const junk = boxes.find((b) => b.specialUse === "\\Junk") ?? boxes.find((b) => JUNK_NAMES.test(b.name));
    const archive = boxes.find((b) => b.path === WARMUP_FOLDER || b.name === WARMUP_FOLDER)?.path
      ?? (await client.mailboxCreate(WARMUP_FOLDER).then((r) => r.path).catch(() => null));

    const locate = async (id: string) => {
      const uids = await client.search({ header: { "message-id": id.replace(/[<>]/g, "") } }, { uid: true });
      return Array.isArray(uids) ? uids : [];
    };

    if (junk) {
      const lock = await client.getMailboxLock(junk.path);
      try {
        for (const id of messageIds) {
          const uids = await locate(id);
          if (!uids.length) continue;
          await client.messageMove(uids, "INBOX", { uid: true });
          found[id] = "SPAM";
        }
      } finally {
        lock.release();
      }
    }

    const lock = await client.getMailboxLock("INBOX");
    try {
      for (const id of messageIds) {
        const uids = await locate(id);
        if (!uids.length) continue;
        await client.messageFlagsAdd(uids, Math.random() < 0.2 ? ["\\Seen", "\\Flagged"] : ["\\Seen"], { uid: true });
        if (archive) await client.messageMove(uids, archive, { uid: true });
        found[id] ??= "INBOX";
      }
    } finally {
      lock.release();
    }
  });
  return found;
}

/** Finds the "Sent" folder of a mailbox (special-use flag first, then usual names in English and French). */
async function sentFolderPath(client: ImapFlow, known?: string | null) {
  const boxes = await client.list();
  if (known && boxes.some((b) => b.path === known)) return known;
  const sent =
    boxes.find((b) => b.specialUse === "\\Sent") ??
    boxes.find((b) => SENT_NAMES.test(b.name)) ??
    boxes.find((b) => /sent|envoy/i.test(b.path));
  return sent?.path ?? null;
}

/**
 * Reads the "Sent" folder (newer than `lastUid`, or the 50 most recent on first sync), read-only.
 * Emails written outside the CRM (webmail, phone) then join the prospect's history too.
 */
export async function fetchSentFolder(config: ImapConfig, state: { folder?: string | null; uidValidity?: string | null; lastUid?: number | null }, opts: { maxSource?: number } = {}) {
  return withImap(config, async (client) => {
    const folder = await sentFolderPath(client, state.folder);
    if (!folder) return { folder: null, uidValidity: null, lastUid: 0, messages: [] as RawInboxMessage[] };
    const lock = await client.getMailboxLock(folder, { readOnly: true });
    try {
      const box = client.mailbox;
      if (!box) return { folder, uidValidity: null, lastUid: 0, messages: [] as RawInboxMessage[] };
      const uidValidity = String(box.uidValidity);
      const lastUid = state.uidValidity === uidValidity && state.folder === folder ? state.lastUid ?? 0 : 0;
      if (!box.exists) return { folder, uidValidity, lastUid, messages: [] as RawInboxMessage[] };
      const range = lastUid ? `${lastUid + 1}:*` : `${Math.max(1, box.exists - 49)}:*`;
      const messages: RawInboxMessage[] = [];
      for await (const msg of client.fetch(
        range,
        { uid: true, envelope: true, internalDate: true, source: { maxLength: opts.maxSource ?? 262_144 } },
        { uid: Boolean(lastUid) },
      )) {
        if (msg.uid > lastUid) messages.push(msg as unknown as RawInboxMessage);
      }
      const newest = messages.reduce((max, m) => Math.max(max, m.uid), lastUid);
      return { folder, uidValidity, lastUid: newest, messages };
    } finally {
      lock.release();
    }
  });
}
