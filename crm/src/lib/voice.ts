import twilio from "twilio";
import { prisma } from "@/lib/db";
import { decryptSecret, encryptSecret } from "@/lib/mailbox";

/**
 * Appels depuis le CRM (Twilio Voice, casque dans le navigateur).
 * Le compte Twilio se règle dans le CRM (Réglages → Téléphonie) : identifiant, jeton (gardé chiffré
 * en base) et numéro affiché. À défaut, les variables TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN et
 * TWILIO_CALLER_ID servent de réglage de secours. La clé API et l'application TwiML du casque sont
 * créées automatiquement au premier appel (IntegrationState « twilio-voice »).
 */
const STATE_ID = "twilio-voice";
const ACCOUNT_ID = "twilio-account";

export const publicBaseUrl = () => (process.env.NEXTAUTH_URL ?? "").replace(/\/+$/, "");
const apiBase = () => (process.env.TWILIO_API_URL ?? "https://api.twilio.com").replace(/\/+$/, "");

export const isAccountSid = (v: string) => /^AC[0-9a-fA-F]{32}$/.test(v);
export const isAuthToken = (v: string) => /^[0-9a-fA-F]{32}$/.test(v);

/** Numéro au format international (+33…). Les numéros français sans indicatif sont complétés. */
export function normalizeE164(raw: string | null | undefined) {
  if (!raw) return null;
  let s = String(raw).replace(/[\s.\-()/]/g, "");
  if (s.startsWith("00")) s = `+${s.slice(2)}`;
  if (/^0[1-9]\d{8}$/.test(s)) s = `+33${s.slice(1)}`;
  if (/^[1-9]\d{8}$/.test(s)) s = `+33${s}`; // 6 12 34 56 78 sans le 0
  return /^\+[1-9]\d{7,14}$/.test(s) ? s : null;
}

export type VoiceSettings = { accountSid: string; authToken: string; callerId: string | null; source: "crm" | "env"; updatedBy?: string | null; updatedAt?: string | null };
type StoredAccount = { accountSid?: string; authToken?: string; callerId?: string | null; updatedBy?: string | null; updatedAt?: string | null };

let cache: { at: number; value: VoiceSettings | null } | null = null;
export const clearVoiceCache = () => { cache = null; };

/** Compte Twilio actif : celui saisi dans le CRM, sinon les variables d'environnement. */
export async function voiceSettings(): Promise<VoiceSettings | null> {
  if (cache && Date.now() - cache.at < 10_000) return cache.value;
  let value: VoiceSettings | null = null;
  const row = await prisma.integrationState.findUnique({ where: { id: ACCOUNT_ID } }).catch(() => null);
  const d = (row?.data ?? {}) as StoredAccount;
  const token = d.authToken ? decryptSecret(d.authToken) : "";
  if (d.accountSid && token) {
    value = { accountSid: d.accountSid, authToken: token, callerId: normalizeE164(d.callerId), source: "crm", updatedBy: d.updatedBy ?? null, updatedAt: d.updatedAt ?? null };
  } else if (process.env.TWILIO_ACCOUNT_SID?.trim() && process.env.TWILIO_AUTH_TOKEN?.trim()) {
    value = { accountSid: process.env.TWILIO_ACCOUNT_SID.trim(), authToken: process.env.TWILIO_AUTH_TOKEN.trim(), callerId: normalizeE164(process.env.TWILIO_CALLER_ID), source: "env" };
  }
  cache = { at: Date.now(), value };
  return value;
}

/** Numéro affiché pour cette personne : le sien s'il est réglé, sinon celui de l'entreprise. */
export async function callerIdFor(userId: string | null | undefined, s: VoiceSettings | null) {
  if (!s) return null;
  if (userId) {
    const u = await prisma.user.findUnique({ where: { id: userId }, select: { voiceCallerId: true } }).catch(() => null);
    const own = normalizeE164(u?.voiceCallerId);
    if (own) return own;
  }
  return s.callerId;
}

/** Le téléphone est utilisable : un compte et un numéro à afficher (pour cette personne si précisée). */
export async function voiceReady(userId?: string | null) {
  return Boolean(await callerIdFor(userId, await voiceSettings()));
}

export async function saveVoiceSettings(input: { accountSid: string; authToken: string; callerId: string | null }, by: string | null) {
  const data: StoredAccount = { accountSid: input.accountSid, authToken: encryptSecret(input.authToken), callerId: input.callerId, updatedBy: by, updatedAt: new Date().toISOString() };
  const before = await voiceSettings();
  await prisma.integrationState.upsert({ where: { id: ACCOUNT_ID }, create: { id: ACCOUNT_ID, data }, update: { data } });
  // Autre compte Twilio : les numéros personnels appartenaient à l'ancien compte
  if (before && before.accountSid !== input.accountSid) await prisma.user.updateMany({ where: { voiceCallerId: { not: null } }, data: { voiceCallerId: null } });
  clearVoiceCache();
}

export async function deleteVoiceSettings() {
  await prisma.integrationState.deleteMany({ where: { id: ACCOUNT_ID } });
  await prisma.user.updateMany({ where: { voiceCallerId: { not: null } }, data: { voiceCallerId: null } });
  clearVoiceCache();
}

// ---------- API Twilio (REST) ----------

export class TwilioError extends Error {
  constructor(message: string, public status: number) { super(message); }
}
type Creds = { accountSid: string; authToken: string };

async function twilioApi<T>(c: Creds, method: "GET" | "POST", path: string, form?: Record<string, string>): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${apiBase()}/2010-04-01/Accounts/${c.accountSid}${path}`, {
      method,
      headers: { Authorization: `Basic ${Buffer.from(`${c.accountSid}:${c.authToken}`).toString("base64")}`, ...(form ? { "Content-Type": "application/x-www-form-urlencoded" } : {}) },
      body: form ? new URLSearchParams(form) : undefined,
      signal: AbortSignal.timeout(12_000),
    });
  } catch {
    throw new TwilioError("Twilio est injoignable pour le moment. Réessaie dans un instant.", 0);
  }
  if (res.status === 401 || res.status === 403) throw new TwilioError("Twilio refuse ces identifiants : vérifie l'identifiant du compte (Account SID) et le jeton (Auth Token).", res.status);
  if (res.status === 404) throw new TwilioError("Compte Twilio introuvable : vérifie l'identifiant du compte (Account SID).", 404);
  const json = (await res.json().catch(() => ({}))) as T & { message?: string };
  if (!res.ok) throw new TwilioError(`Twilio a répondu une erreur (${res.status})${json.message ? ` : ${json.message}` : ""}.`, res.status);
  return json;
}

/** Vérifie les identifiants auprès de Twilio et renvoie le nom et l'état du compte. */
export async function checkTwilioAccount(c: Creds) {
  const a = await twilioApi<{ friendly_name?: string; status?: string; type?: string }>(c, "GET", ".json");
  return { name: a.friendly_name ?? "", status: a.status ?? "", type: a.type ?? "" };
}

export type TwilioNumber = { number: string; label: string; kind: "achete" | "verifie" };

/** Numéros utilisables comme numéro affiché : achetés chez Twilio ou vérifiés (Verified Caller IDs). */
export async function listTwilioNumbers(c: Creds): Promise<TwilioNumber[]> {
  const [owned, verified] = await Promise.all([
    twilioApi<{ incoming_phone_numbers?: { phone_number: string; friendly_name?: string }[] }>(c, "GET", "/IncomingPhoneNumbers.json?PageSize=100"),
    twilioApi<{ outgoing_caller_ids?: { phone_number: string; friendly_name?: string }[] }>(c, "GET", "/OutgoingCallerIds.json?PageSize=100"),
  ]);
  const out = new Map<string, TwilioNumber>();
  for (const n of owned.incoming_phone_numbers ?? []) out.set(n.phone_number, { number: n.phone_number, label: n.friendly_name || n.phone_number, kind: "achete" });
  for (const n of verified.outgoing_caller_ids ?? []) if (!out.has(n.phone_number)) out.set(n.phone_number, { number: n.phone_number, label: n.friendly_name || n.phone_number, kind: "verifie" });
  return [...out.values()];
}

export type VoiceSettingsView = {
  configured: boolean; source: "crm" | "env" | null; accountSid: string | null; callerId: string | null; myCallerId: string | null;
  updatedBy: string | null; updatedAt: string | null;
  account: { name: string; status: string; type: string } | null; numbers: TwilioNumber[]; error: string | null;
};

/** État affiché sur la page Téléphonie. Le jeton n'en fait jamais partie. */
export async function voiceSettingsView(userId: string): Promise<VoiceSettingsView> {
  const s = await voiceSettings();
  const me = await prisma.user.findUnique({ where: { id: userId }, select: { voiceCallerId: true } });
  const view: VoiceSettingsView = {
    configured: Boolean(s), source: s?.source ?? null, accountSid: s?.accountSid ?? null, callerId: s?.callerId ?? null, myCallerId: normalizeE164(me?.voiceCallerId),
    updatedBy: s?.updatedBy ?? null, updatedAt: s?.updatedAt ?? null, account: null, numbers: [], error: null,
  };
  if (!s) return view;
  try {
    [view.account, view.numbers] = await Promise.all([checkTwilioAccount(s), listTwilioNumbers(s)]);
  } catch (e) {
    view.error = e instanceof TwilioError ? e.message : "Vérification Twilio impossible.";
  }
  return view;
}

type VoiceState = { accountSid: string; apiKeySid: string; apiKeySecret: string; appSid: string; voiceUrl: string };

/** Clé API + application TwiML du casque (création une seule fois par compte, URL tenue à jour). */
export async function ensureVoiceResources(c: Creds): Promise<VoiceState> {
  const voiceUrl = `${publicBaseUrl()}/api/voice/twiml`;
  const row = await prisma.integrationState.findUnique({ where: { id: STATE_ID } });
  const stored = (row?.data ?? {}) as Partial<VoiceState>;
  let s: Partial<VoiceState> = stored.accountSid === c.accountSid ? { ...stored, apiKeySecret: stored.apiKeySecret ? decryptSecret(stored.apiKeySecret) || stored.apiKeySecret : undefined } : { accountSid: c.accountSid };
  let changed = false;
  if (!s.apiKeySid || !s.apiKeySecret) {
    const key = await twilioApi<{ sid: string; secret: string }>(c, "POST", "/Keys.json", { FriendlyName: "crm-drone-eclat" });
    s = { ...s, apiKeySid: key.sid, apiKeySecret: key.secret }; changed = true;
  }
  if (!s.appSid) {
    const app = await twilioApi<{ sid: string }>(c, "POST", "/Applications.json", { FriendlyName: "CRM Drone Eclat", VoiceUrl: voiceUrl, VoiceMethod: "POST" });
    s = { ...s, appSid: app.sid, voiceUrl }; changed = true;
  } else if (s.voiceUrl !== voiceUrl) {
    await twilioApi(c, "POST", `/Applications/${s.appSid}.json`, { VoiceUrl: voiceUrl, VoiceMethod: "POST" });
    s = { ...s, voiceUrl }; changed = true;
  }
  if (changed) {
    const data = { ...s, apiKeySecret: encryptSecret(s.apiKeySecret!) };
    await prisma.integrationState.upsert({ where: { id: STATE_ID }, create: { id: STATE_ID, data }, update: { data } });
  }
  return s as VoiceState;
}

/** Jeton du casque navigateur (1 h), identité = id de l'utilisateur CRM. */
export async function voiceToken(userId: string, c: Creds) {
  const s = await ensureVoiceResources(c);
  const { AccessToken } = twilio.jwt;
  const token = new AccessToken(s.accountSid, s.apiKeySid, s.apiKeySecret, { identity: userId, ttl: 3600 });
  token.addGrant(new AccessToken.VoiceGrant({ outgoingApplicationSid: s.appSid, incomingAllow: false }));
  return token.toJwt();
}

/** Signature Twilio vérifiée sur l'URL publique (derrière le proxy, l'URL vue par l'app est interne). */
export function validSignature(authToken: string, req: Request, params: Record<string, string>) {
  const signature = req.headers.get("x-twilio-signature");
  if (!signature || !authToken) return false;
  const u = new URL(req.url);
  return twilio.validateRequest(authToken, signature, `${publicBaseUrl()}${u.pathname}${u.search}`, params);
}

/** Vérifie qu'une requête vient bien de Twilio, avec le jeton du compte actif. */
export async function isFromTwilio(req: Request, params: Record<string, string>) {
  if (process.env.TWILIO_VALIDATE === "0") return true; // débogage uniquement
  const s = await voiceSettings();
  return s ? validSignature(s.authToken, req, params) : false;
}

export async function formParams(req: Request) {
  const form = await req.formData();
  return Object.fromEntries([...form.entries()].map(([k, v]) => [k, String(v)]));
}

export const twiml = (xml: string) => new Response(`<?xml version="1.0" encoding="UTF-8"?><Response>${xml}</Response>`, { headers: { "Content-Type": "text/xml" } });
export const xmlEscape = (s: string) => s.replace(/[<>&'"]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", "'": "&apos;", '"': "&quot;" })[c]!);

/**
 * Issue d'un appel d'après le statut final Twilio (avant qualification par l'appelant).
 * « failed » peut venir du numéro comme d'un réglage Twilio (numéro affiché non vérifié, pays non
 * autorisé) : on ne conclut pas « faux numéro », on le signale dans le libellé.
 */
export function outcomeFromDial(status: string | undefined, duration: number) {
  if (status === "completed" && duration > 0) return "CONNECTED" as const;
  if (status === "busy") return "BUSY" as const;
  return "NO_ANSWER" as const;
}

export const dialFailed = (status: string | undefined) => status === "failed";
