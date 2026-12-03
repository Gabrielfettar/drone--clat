/**
 * Historique mail d'un prospect : fonctions pures (testées) pour rattacher un mail à une fiche
 * et en tirer des indicateurs (délai de réponse, mail en attente de réponse…).
 */

const EMAIL_RE = /[a-z0-9._%+'-]+@[a-z0-9.-]+\.[a-z]{2,}/gi;

/** Adresses e-mail contenues dans un champ « À » (« Nom <a@b.fr>, c@d.fr »), en minuscules, sans doublon. */
export function extractAddresses(value: string | null | undefined): string[] {
  return [...new Set((value ?? "").match(EMAIL_RE)?.map((a) => a.toLowerCase()) ?? [])];
}

/** L'adresse « de l'autre côté » : l'expéditeur d'un mail reçu, les destinataires d'un mail envoyé. */
export function counterpartAddresses(msg: { direction: string; fromEmail: string; toEmail?: string | null }): string[] {
  return msg.direction === "OUT" ? extractAddresses(msg.toEmail) : extractAddresses(msg.fromEmail);
}

export const MAIL_ORIGIN_LABEL: Record<string, string> = {
  CRM_REPLY: "Réponse depuis le CRM",
  CRM_COMPOSE: "Écrit depuis le CRM",
  CRM_PROPOSAL: "Proposition commerciale",
  BROCHURE: "Brochure automatique",
  QUOTE: "Envoi du devis",
  FOLLOW_UP: "Relance programmée",
  MAILBOX_SENT: "Écrit depuis la messagerie",
};

export function mailOriginLabel(origin: string | null | undefined, direction: string) {
  if (origin && MAIL_ORIGIN_LABEL[origin]) return MAIL_ORIGIN_LABEL[origin];
  return direction === "OUT" ? "Envoyé" : "Reçu";
}

export type MailStatInput = { direction: string; receivedAt: Date; isAutomated?: boolean | null; isWarmup?: boolean | null };

export type MailStats = {
  received: number;
  sent: number;
  lastInAt: Date | null;
  lastOutAt: Date | null;
  /** Le dernier mail du fil vient du client et n'a pas encore de réponse. */
  awaitingReply: boolean;
  /** Depuis combien d'heures le client attend (si awaitingReply). */
  waitingHours: number | null;
  /** Délai moyen entre un mail du client et notre réponse suivante, en heures. */
  avgResponseHours: number | null;
  responses: number;
};

/** Indicateurs d'un fil d'échanges : volumes, réactivité, mail en souffrance. */
export function mailStats(messages: MailStatInput[], now = new Date()): MailStats {
  const list = messages
    .filter((m) => !m.isWarmup)
    .slice()
    .sort((a, b) => a.receivedAt.getTime() - b.receivedAt.getTime());
  const human = list.filter((m) => m.direction === "OUT" || !m.isAutomated);
  let pendingSince: Date | null = null;
  const delays: number[] = [];
  for (const m of human) {
    if (m.direction === "IN") {
      pendingSince ??= m.receivedAt; // on mesure depuis le premier mail resté sans réponse
    } else if (pendingSince) {
      delays.push((m.receivedAt.getTime() - pendingSince.getTime()) / 3_600_000);
      pendingSince = null;
    }
  }
  const ins = list.filter((m) => m.direction === "IN");
  const outs = list.filter((m) => m.direction === "OUT");
  const round1 = (n: number) => Math.round(n * 10) / 10;
  return {
    received: ins.length,
    sent: outs.length,
    lastInAt: ins.at(-1)?.receivedAt ?? null,
    lastOutAt: outs.at(-1)?.receivedAt ?? null,
    awaitingReply: pendingSince !== null,
    waitingHours: pendingSince ? round1((now.getTime() - pendingSince.getTime()) / 3_600_000) : null,
    avgResponseHours: delays.length ? round1(delays.reduce((s, d) => s + d, 0) / delays.length) : null,
    responses: delays.length,
  };
}

/** « 2 h », « 1,5 j » : un délai lisible. */
export function formatDelay(hours: number | null | undefined) {
  if (hours === null || hours === undefined) return "—";
  if (hours < 1) return `${Math.max(1, Math.round(hours * 60))} min`;
  if (hours < 48) return `${Math.round(hours)} h`;
  return `${(Math.round((hours / 24) * 10) / 10).toString().replace(".", ",")} j`;
}

/** Objet de réponse : « Re: » une seule fois. */
export function replySubject(subject: string) {
  const s = subject.trim() || "(sans objet)";
  return /^(re|rép|rep)\s*:/i.test(s) ? s : `Re: ${s}`;
}
