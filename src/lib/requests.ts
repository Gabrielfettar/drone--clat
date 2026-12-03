import { z } from 'zod';
import { site } from '@/config/site';

/**
 * Appels à l'action courts : brochure, rappel immédiat, rendez-vous, message.
 * Schéma partagé client / serveur. La demande d'étude détaillée garde son propre parcours (lib/lead.ts).
 */
export const REQUEST_KINDS = ['brochure', 'rappel', 'rdv', 'message'] as const;
export type RequestKind = (typeof REQUEST_KINDS)[number];

export const APPT_TYPES = ['Visite sur place', 'Appel téléphonique'] as const;
export const APPT_SLOTS = ['Matin (9 h – 12 h)', 'Après-midi (14 h – 18 h)'] as const;

const phoneFr = /^(?:(?:\+|00)33\s?|0)[1-9](?:[\s.-]?\d{2}){4}$/;
const firstName = z.string().trim().min(2, 'Indiquez votre prénom.').max(60);
const lastName = z.string().trim().min(2, 'Indiquez votre nom.').max(60);
const phone = z.string().trim().regex(phoneFr, 'Numéro français, par exemple 06 12 34 56 78.');
const email = z.string().trim().email('Adresse e-mail invalide.').max(120);
const consent = z.literal('on', { errorMap: () => ({ message: 'Votre accord est nécessaire pour vous recontacter.' }) });
const optText = (n: number) => z.string().trim().max(n).optional().or(z.literal(''));
const attribution = {
  source: optText(200), utmSource: optText(120), utmMedium: optText(120), utmCampaign: optText(120), utmTerm: optText(120), utmContent: optText(120),
  clickId: z.enum(['google-ads', 'meta', 'microsoft-ads']).optional(), landing: optText(200), referrer: optText(120),
};

export const requestSchemas = {
  brochure: z.object({ kind: z.literal('brochure'), firstName, lastName, phone, email, consent, ...attribution }),
  rappel: z.object({ kind: z.literal('rappel'), firstName, lastName: optText(60), phone, postalCode: z.string().trim().regex(/^\d{5}$/, 'Code postal à 5 chiffres.').optional().or(z.literal('')), consent, ...attribution }),
  rdv: z.object({
    kind: z.literal('rdv'), firstName, lastName, phone, email,
    apptType: z.enum(APPT_TYPES, { errorMap: () => ({ message: 'Choisissez le type de rendez-vous.' }) }),
    apptDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Choisissez un jour.'),
    apptSlot: z.enum(APPT_SLOTS, { errorMap: () => ({ message: 'Choisissez un créneau.' }) }),
    postalCode: z.string().trim().regex(/^\d{5}$/, 'Code postal à 5 chiffres.'),
    city: optText(80), consent, ...attribution,
  }),
  message: z.object({ kind: z.literal('message'), firstName, lastName: optText(60), email, phone: phone.optional().or(z.literal('')), message: z.string().trim().min(10, 'Votre message est un peu court.').max(3000, '3000 caractères maximum.'), consent, ...attribution }),
} as const;

export const requestSchema = z.discriminatedUnion('kind', [requestSchemas.brochure, requestSchemas.rappel, requestSchemas.rdv, requestSchemas.message]);
export type ContactRequest = z.infer<typeof requestSchema>;
export const REQUEST_FIELDS = ['kind', 'firstName', 'lastName', 'phone', 'email', 'postalCode', 'city', 'apptType', 'apptDate', 'apptSlot', 'message', 'consent'] as const;

export const KIND_LABEL: Record<RequestKind, string> = {
  brochure: 'Brochure', rappel: 'Rappel sous 15 min', rdv: 'Rendez-vous', message: 'Message',
};

/* ---------- Horaires de rappel (heure de Paris) ---------- */

/** Jour de la semaine (0 = dimanche) et heure décimale à Paris. */
function parisClock(d: Date) {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Paris', weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
  const day = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(get('weekday'));
  return { day, hour: Number(get('hour')) + Number(get('minute')) / 60 };
}

/**
 * Promesse de rappel : sous 15 min pendant les horaires, sinon à l'ouverture suivante.
 * `by` est l'heure limite (envoyée au CRM pour dater la tâche), `label` la phrase affichée au visiteur.
 */
export function callbackPromise(now = new Date()) {
  const { delayMin, hours } = site.callback;
  if (!hours) return { open: true, by: new Date(now.getTime() + delayMin * 60_000), label: `On vous rappelle dans les ${delayMin} minutes.` };
  const { days, from, to } = hours;
  const c = parisClock(now);
  if (days.includes(c.day) && c.hour >= from && c.hour < to - delayMin / 60) {
    return { open: true, by: new Date(now.getTime() + delayMin * 60_000), label: `On vous rappelle dans les ${delayMin} minutes.` };
  }
  // Ouverture suivante : on avance heure par heure jusqu'à la prochaine plage (au plus 8 jours).
  let t = new Date(now.getTime());
  t.setUTCMinutes(0, 0, 0);
  for (let i = 0; i < 24 * 8; i++) {
    t = new Date(t.getTime() + 3600_000);
    const k = parisClock(t);
    if (days.includes(k.day) && Math.floor(k.hour) === from) break;
  }
  const by = new Date(t.getTime() + delayMin * 60_000);
  const sameDay = parisClock(now).day === parisClock(t).day && t.getTime() - now.getTime() < 24 * 3600_000;
  const dayName = t.toLocaleDateString('fr-FR', { timeZone: 'Europe/Paris', weekday: 'long' });
  const tomorrow = !sameDay && t.getTime() - now.getTime() < 36 * 3600_000 && (parisClock(t).day - parisClock(now).day + 7) % 7 === 1;
  return { open: false, by, label: `Nous sommes fermés. On vous rappelle ${sameDay ? 'ce matin' : tomorrow ? 'demain' : dayName} dès ${from} h.` };
}

/** Jours proposés pour un rendez-vous : les 10 prochains jours ouvrés (lundi – samedi), à partir de demain. */
export function apptDays(now = new Date(), count = 10) {
  const out: { iso: string; label: string; short: string }[] = [];
  const d = new Date(now.getTime());
  while (out.length < count) {
    d.setTime(d.getTime() + 24 * 3600_000);
    const c = parisClock(d);
    if (c.day === 0) continue;
    const iso = d.toLocaleDateString('en-CA', { timeZone: 'Europe/Paris' });
    out.push({
      iso,
      label: d.toLocaleDateString('fr-FR', { timeZone: 'Europe/Paris', weekday: 'long', day: 'numeric', month: 'long' }),
      short: d.toLocaleDateString('fr-FR', { timeZone: 'Europe/Paris', weekday: 'short', day: 'numeric' }).replace('.', ''),
    });
  }
  return out;
}
