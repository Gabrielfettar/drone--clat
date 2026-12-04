/**
 * Choix du visiteur, par usage (recommandations CNIL) :
 * - `visit` : suivi de la visite pour préparer notre réponse (ville approximative, pages vues, appareil) ;
 * - `ads`   : Pixel Meta (mesure et ciblage publicitaires), seulement si le Pixel est configuré.
 * Le choix lui-même est gardé dans le navigateur (localStorage « de-consent ») pour ne pas reposer la question
 * à chaque page : c'est un traceur strictement nécessaire, exempté de consentement.
 * Durée : 6 mois, puis la question est reposée.
 */
export type ConsentChoice = { v: 2; ads: boolean; visit: boolean; at: number };

const KEY = 'de-consent';
const MAX_AGE_MS = 182 * 24 * 3600_000;
export const CONSENT_EVENT = 'de-consent-change';
export const CONSENT_OPEN_EVENT = 'de-consent-open';

export const adsAvailable = () => Boolean(process.env.NEXT_PUBLIC_META_PIXEL_ID);
/** Suivi de visite actif, sauf si NEXT_PUBLIC_VISIT_TRACKING=off. */
export const visitAvailable = () => process.env.NEXT_PUBLIC_VISIT_TRACKING !== 'off';
/** Un usage soumis à consentement est-il actif sur le site ? Sinon, aucun bandeau. */
export const consentNeeded = () => adsAvailable() || visitAvailable();

export function readConsent(): ConsentChoice | null {
  if (typeof window === 'undefined') return null;
  try {
    const c = JSON.parse(window.localStorage.getItem(KEY) ?? 'null') as ConsentChoice | null;
    // Un ancien choix (v1, publicité seule) ne couvre pas le suivi de visite : la question est reposée.
    if (!c || c.v !== 2 || typeof c.ads !== 'boolean' || typeof c.visit !== 'boolean' || typeof c.at !== 'number') return null;
    if (Date.now() - c.at > MAX_AGE_MS) return null;
    return c;
  } catch {
    return null;
  }
}

export function saveConsent(choice: { ads: boolean; visit: boolean }) {
  const c: ConsentChoice = { v: 2, ads: choice.ads && adsAvailable(), visit: choice.visit && visitAvailable(), at: Date.now() };
  try { window.localStorage.setItem(KEY, JSON.stringify(c)); } catch { /* navigation privée : le choix vaut pour la page */ }
  window.dispatchEvent(new CustomEvent<ConsentChoice>(CONSENT_EVENT, { detail: c }));
  if (!c.ads) clearMetaCookies();
  if (!c.visit) { try { window.localStorage.removeItem('de-visite'); } catch { /* rien à effacer */ } }
}

export const adsAllowed = () => readConsent()?.ads === true;
export const visitAllowed = () => readConsent()?.visit === true;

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
