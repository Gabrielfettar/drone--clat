/**
 * Demandes courtes du site (appels à l'action) : brochure, rappel immédiat, rendez-vous, message.
 * Elles arrivent par le même point d'entrée que les demandes de devis (/api/inbound/devis) avec
 * un champ `kind`. Ce module décide, sans base de données, du libellé, de l'étiquette et de la
 * tâche à créer pour chacune. Testé dans site-requests.test.ts.
 */

export const REQUEST_KINDS = ["devis", "brochure", "rappel", "rdv", "message"] as const;
export type RequestKind = (typeof REQUEST_KINDS)[number];

export type RequestFields = {
  kind?: string; ref?: string; receivedAt?: string; city?: string;
  /** Rappel : heure limite promise au visiteur (ISO), calculée par le site selon les horaires de rappel. */
  callbackBy?: string;
  /** Rendez-vous : type, jour (AAAA-MM-JJ) et créneau souhaités. */
  apptType?: string; apptDate?: string; apptSlot?: string;
  /** Brochure : partie par e-mail depuis la boîte du CRM ? (rempli par le CRM au moment de l'envoi) */
  brochureSent?: string; brochureFrom?: string; brochureError?: string;
};

export type RequestPlan = {
  kind: RequestKind;
  intro: string;
  tag: string;
  activity: string;
  task: { title: (who: string) => string; priority: "LOW" | "MEDIUM" | "HIGH" | "URGENT"; dueAt: Date; nextStep: string };
};

export function requestKind(k: unknown): RequestKind {
  return REQUEST_KINDS.includes(k as RequestKind) ? (k as RequestKind) : "devis";
}

const paris = (d: Date, opts: Intl.DateTimeFormatOptions) => d.toLocaleString("fr-FR", { timeZone: "Europe/Paris", ...opts });

/** « mardi 9 décembre » à partir de « 2026-12-09 » (null si la date est invalide). */
export function frenchDay(iso?: string) {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const d = new Date(`${iso}T12:00:00Z`);
  return Number.isNaN(d.getTime()) ? null : paris(d, { weekday: "long", day: "numeric", month: "long" });
}

/** Tâche et libellés pour une demande courte. Renvoie null pour une demande de devis classique. */
export function requestPlan(w: RequestFields, now = new Date()): RequestPlan | null {
  const kind = requestKind(w.kind);
  const ref = w.ref ? ` (réf. ${w.ref})` : "";
  const at = w.receivedAt && !Number.isNaN(Date.parse(w.receivedAt)) ? `, le ${paris(new Date(w.receivedAt), { dateStyle: "short", timeStyle: "short" })}` : "";
  const where = w.city ? ` (${w.city})` : "";
  switch (kind) {
    case "brochure": {
      const sent = w.brochureSent === "oui";
      return {
        kind, tag: "brochure",
        intro: `Brochure demandée sur le site${ref}${at}. ${sent ? `Brochure envoyée automatiquement par e-mail${w.brochureFrom ? ` depuis ${w.brochureFrom}` : ""}.` : `Brochure PAS envoyée par e-mail${w.brochureError ? ` (${w.brochureError})` : ""} : le visiteur l'a téléchargée sur le site, à renvoyer à la main.`}`,
        activity: sent ? "Brochure envoyée" : "Brochure demandée (non envoyée)",
        task: sent
          ? { title: (who) => `Appeler après la brochure — ${who}${where}`, priority: "MEDIUM", dueAt: new Date(now.getTime() + 24 * 3600_000), nextStep: "Prochaine étape : appeler sous 24 h, demander l'adresse et des photos du toit, proposer l'étude gratuite." }
          : { title: (who) => `Envoyer la brochure puis appeler — ${who}${where}`, priority: "HIGH", dueAt: new Date(now.getTime() + 2 * 3600_000), nextStep: "Prochaine étape : envoyer la brochure par e-mail (boîte mail du CRM à connecter dans Boîtes mail), puis appeler." },
      };
    }
    case "rappel": {
      const by = w.callbackBy && !Number.isNaN(Date.parse(w.callbackBy)) ? new Date(w.callbackBy) : new Date(now.getTime() + 15 * 60_000);
      const late = by.getTime() - now.getTime() > 20 * 60_000;
      return {
        kind, tag: "rappel-15min",
        intro: `Demande de rappel immédiat sur le site${ref}${at}. Promis au visiteur : rappel avant ${paris(by, late ? { weekday: "long", hour: "2-digit", minute: "2-digit" } : { hour: "2-digit", minute: "2-digit" })}.`,
        activity: "Rappel demandé (15 min)",
        task: { title: (who) => `⚡ Rappeler sous 15 min — ${who}${where}`, priority: "URGENT", dueAt: by, nextStep: "Prochaine étape : appeler maintenant. Le délai de 15 minutes a été promis sur le site." },
      };
    }
    case "rdv": {
      const day = frenchDay(w.apptDate);
      const what = [w.apptType || "Rendez-vous", day && `le ${day}`, w.apptSlot && `(${w.apptSlot})`].filter(Boolean).join(" ");
      return {
        kind, tag: "rdv-site",
        intro: `Demande de rendez-vous sur le site${ref}${at} : ${what}. Créneau souhaité, à confirmer avec le client.`,
        activity: "Rendez-vous demandé",
        task: { title: (who) => `Confirmer le rendez-vous — ${who}${day ? `, ${day}` : ""}`, priority: "HIGH", dueAt: new Date(now.getTime() + 2 * 3600_000), nextStep: "Prochaine étape : appeler le client pour confirmer le créneau, puis créer le rendez-vous dans l'agenda." },
      };
    }
    case "message":
      return {
        kind, tag: "message-site",
        intro: `Message écrit depuis la page contact du site${ref}${at}.`,
        activity: "Message reçu",
        task: { title: (who) => `Répondre au message — ${who}${where}`, priority: "HIGH", dueAt: new Date(now.getTime() + 4 * 3600_000), nextStep: "Prochaine étape : répondre par e-mail (ou appeler si un numéro est donné)." },
      };
    default:
      return null;
  }
}
