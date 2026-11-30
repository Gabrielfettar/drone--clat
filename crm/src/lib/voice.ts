import twilio from "twilio";
import { prisma } from "@/lib/db";

/**
 * Appels depuis le CRM (Twilio Voice, casque dans le navigateur).
 * Il suffit de TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN et TWILIO_CALLER_ID (numéro affiché,
 * acheté ou vérifié dans Twilio). La clé API et l'application TwiML nécessaires au casque
 * sont créées automatiquement au premier appel et gardées en base (IntegrationState « twilio-voice »).
 */
const STATE_ID = "twilio-voice";

export const voiceConfigured = () => Boolean(process.env.TWILIO_ACCOUNT_SID?.trim() && process.env.TWILIO_AUTH_TOKEN?.trim());
export const defaultCallerId = () => normalizeE164(process.env.TWILIO_CALLER_ID) ?? null;
export const publicBaseUrl = () => (process.env.NEXTAUTH_URL ?? "").replace(/\/+$/, "");

export function twilioClient() {
  return twilio(process.env.TWILIO_ACCOUNT_SID!.trim(), process.env.TWILIO_AUTH_TOKEN!.trim());
}

/** Numéro au format international (+33…). Les numéros français sans indicatif sont complétés. */
export function normalizeE164(raw: string | null | undefined) {
  if (!raw) return null;
  let s = String(raw).replace(/[\s.\-()/]/g, "");
  if (s.startsWith("00")) s = `+${s.slice(2)}`;
  if (/^0[1-9]\d{8}$/.test(s)) s = `+33${s.slice(1)}`;
  if (/^[1-9]\d{8}$/.test(s)) s = `+33${s}`; // 6 12 34 56 78 sans le 0
  return /^\+[1-9]\d{7,14}$/.test(s) ? s : null;
}

type VoiceState = { accountSid: string; apiKeySid: string; apiKeySecret: string; appSid: string; voiceUrl: string };

/** Clé API + application TwiML (création une seule fois, URL tenue à jour). */
export async function ensureVoiceResources(): Promise<VoiceState> {
  const accountSid = process.env.TWILIO_ACCOUNT_SID!.trim();
  const voiceUrl = `${publicBaseUrl()}/api/voice/twiml`;
  const row = await prisma.integrationState.findUnique({ where: { id: STATE_ID } });
  let s = (row?.data ?? {}) as Partial<VoiceState>;
  if (s.accountSid !== accountSid) s = { accountSid };
  const client = twilioClient();
  let changed = false;
  if (!s.apiKeySid || !s.apiKeySecret) {
    const key = await client.newKeys.create({ friendlyName: "crm-drone-eclat" });
    s.apiKeySid = key.sid; s.apiKeySecret = key.secret; changed = true;
  }
  if (!s.appSid) {
    const app = await client.applications.create({ friendlyName: "CRM Drone Eclat", voiceUrl, voiceMethod: "POST" });
    s.appSid = app.sid; s.voiceUrl = voiceUrl; changed = true;
  } else if (s.voiceUrl !== voiceUrl) {
    await client.applications(s.appSid).update({ voiceUrl, voiceMethod: "POST" });
    s.voiceUrl = voiceUrl; changed = true;
  }
  if (changed) {
    await prisma.integrationState.upsert({ where: { id: STATE_ID }, create: { id: STATE_ID, data: s }, update: { data: s } });
  }
  return s as VoiceState;
}

/** Jeton du casque navigateur (1 h), identité = id de l'utilisateur CRM. */
export async function voiceToken(userId: string) {
  const s = await ensureVoiceResources();
  const { AccessToken } = twilio.jwt;
  const token = new AccessToken(s.accountSid, s.apiKeySid, s.apiKeySecret, { identity: userId, ttl: 3600 });
  token.addGrant(new AccessToken.VoiceGrant({ outgoingApplicationSid: s.appSid, incomingAllow: false }));
  return token.toJwt();
}

/** Vérifie qu'une requête vient bien de Twilio (signature sur l'URL publique + paramètres). */
export function isFromTwilio(req: Request, params: Record<string, string>) {
  if (process.env.TWILIO_VALIDATE === "0") return true; // débogage uniquement
  const signature = req.headers.get("x-twilio-signature");
  if (!signature || !voiceConfigured()) return false;
  const u = new URL(req.url);
  const url = `${publicBaseUrl()}${u.pathname}${u.search}`;
  return twilio.validateRequest(process.env.TWILIO_AUTH_TOKEN!.trim(), signature, url, params);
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
