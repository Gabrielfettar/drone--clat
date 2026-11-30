/**
 * Choix du visiteur sur les cookies publicitaires (Pixel Meta).
 * Le choix lui-même est gardé dans le navigateur (localStorage « de-consent ») pour ne pas reposer la question
 * à chaque page : c'est un traceur strictement nécessaire, exempté de consentement.
 * Durée : 6 mois, puis la question est reposée (recommandation CNIL).
 */
export type ConsentChoice = { v: 1; ads: boolean; at: number };

const KEY = 'de-consent';
const MAX_AGE_MS = 182 * 24 * 3600_000;
export const CONSENT_EVENT = 'de-consent-change';
export const CONSENT_OPEN_EVENT = 'de-consent-open';

/** Un service soumis à consentement est-il actif sur le site ? Sinon, aucun bandeau. */
export const consentNeeded = () => Boolean(process.env.NEXT_PUBLIC_META_PIXEL_ID);

export function readConsent(): ConsentChoice | null {
  if (typeof window === 'undefined') return null;
  try {
    const c = JSON.parse(window.localStorage.getItem(KEY) ?? 'null') as ConsentChoice | null;
    if (!c || c.v !== 1 || typeof c.ads !== 'boolean' || typeof c.at !== 'number') return null;
    if (Date.now() - c.at > MAX_AGE_MS) return null;
    return c;
  } catch {
    return null;
  }
}

export function saveConsent(ads: boolean) {
  const c: ConsentChoice = { v: 1, ads, at: Date.now() };
  try { window.localStorage.setItem(KEY, JSON.stringify(c)); } catch { /* navigation privée : le choix vaut pour la page */ }
  window.dispatchEvent(new CustomEvent<ConsentChoice>(CONSENT_EVENT, { detail: c }));
  if (!ads) clearMetaCookies();
}

export const adsAllowed = () => readConsent()?.ads === true;

export function openConsent() {
  window.dispatchEvent(new Event(CONSENT_OPEN_EVENT));
}

/** Retrait du consentement : on efface les cookies déjà posés par le Pixel. */
function clearMetaCookies() {
  const host = window.location.hostname.replace(/^www\./, '');
  for (const name of ['_fbp', '_fbc']) {
    for (const domain of ['', `; domain=.${host}`, `; domain=${window.location.hostname}`]) {
      document.cookie = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/${domain}`;
    }
  }
}
