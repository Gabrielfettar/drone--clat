import { createHmac, timingSafeEqual } from "crypto";
import type { CallOutcome, LeadStatus } from "@prisma/client";

/**
 * Lien entre le dialer (service Node séparé) et le CRM.
 * Chaque requête est signée : HMAC-SHA256 de `${timestamp}.${corps}` avec le secret partagé
 * (CRM_DIALER_SECRET côté CRM, CRM_LINK_SECRET côté dialer). Une requête signée depuis plus de 5 min est refusée.
 */
export const DIALER_TOLERANCE_MS = 5 * 60 * 1000;

export const dialerSecret = () => process.env.CRM_DIALER_SECRET ?? "";
export const dialerUrl = () => (process.env.DIALER_URL ?? "").replace(/\/+$/, "");

export function signBody(secret: string, timestamp: string, body: string) {
  return createHmac("sha256", secret).update(`${timestamp}.${body}`).digest("hex");
}

export function verifySignature(secret: string, timestamp: string | null, body: string, signature: string | null) {
  if (!secret || !timestamp || !signature) return false;
  const ts = Number(timestamp);
  if (!Number.isFinite(ts) || Math.abs(Date.now() - ts) > DIALER_TOLERANCE_MS) return false;
  const expected = Buffer.from(signBody(secret, timestamp, body), "utf8");
  const received = Buffer.from(signature, "utf8");
  return expected.length === received.length && timingSafeEqual(expected, received);
}

/** Résultat brut du dialer (issue d'un appel, avant qualification). */
export function mapCompletedOutcome(outcome: string, amd?: string): CallOutcome {
  if (amd === "machine" || outcome === "repondeur") return "VOICEMAIL";
  if (outcome === "connecte" || outcome === "termine") return "CONNECTED";
  if (outcome === "occupe") return "BUSY";
  return "NO_ANSWER";
}

/** Qualification saisie par l'appelant dans le dialer. */
export const DISPOSITION_TO_OUTCOME: Record<string, CallOutcome> = {
  rdv: "MEETING_BOOKED",
  a_suivre: "CALLBACK_SCHEDULED",
  pas_interesse: "NOT_INTERESTED",
  mauvais_contact: "WRONG_NUMBER",
  pas_de_reponse: "NO_ANSWER",
};

export const DISPOSITION_TO_LEAD_STATUS: Partial<Record<string, LeadStatus>> = {
  rdv: "BOOKED_CALL",
  pas_interesse: "LOST",
};

export const DISPOSITION_LABELS: Record<string, string> = {
  rdv: "RDV pris",
  a_suivre: "À rappeler",
  pas_interesse: "Pas intéressé",
  mauvais_contact: "Mauvais numéro",
  pas_de_reponse: "Pas de réponse",
};
