import { captureAttribution, sourceLabel } from '@/lib/attribution';
import { visitAllowed } from '@/lib/consent';

/**
 * Journal de visite, tenu UNIQUEMENT avec l'accord du visiteur (usage « visit » du bandeau).
 * Il reste dans son navigateur (localStorage « de-visite », 6 mois au plus) et n'est envoyé
 * qu'avec une demande qu'il valide lui-même : sans demande, rien ne quitte son appareil.
 * Contenu : dates et nombre de visites, provenance de chaque visite, pages vues (chemin + durée),
 * actions utiles (vérification de zone, ouverture d'un formulaire, étapes du devis).
 * Retrait du consentement = effacement immédiat (lib/consent.ts).
 */
export type VisitJournal = {
  v: 1;
  firstAt: number; lastAt: number; visits: number;
  /** Provenance de chaque visite (libellé lisible), la plus récente en dernier. */
  sources: { at: number; label: string; campaign?: string; landing?: string }[];
  /** Pages vues : chemin, heure d'arrivée, secondes passées (mises à jour en quittant la page). */
  pages: { p: string; at: number; s?: number }[];
  /** Actions : libellé court et heure. */
  events: { e: string; at: number }[];
};

const KEY = 'de-visite';
const SESSION_GAP_MS = 30 * 60_000;
const MAX_AGE_MS = 182 * 24 * 3600_000;
const MAX_PAGES = 60, MAX_EVENTS = 40, MAX_SOURCES = 10;

function read(): VisitJournal | null {
  try {
    const j = JSON.parse(window.localStorage.getItem(KEY) ?? 'null') as VisitJournal | null;
    if (!j || j.v !== 1 || Date.now() - j.firstAt > MAX_AGE_MS) return null;
    return j;
  } catch { return null; }
}
function write(j: VisitJournal) {
  j.pages = j.pages.slice(-MAX_PAGES); j.events = j.events.slice(-MAX_EVENTS); j.sources = j.sources.slice(-MAX_SOURCES);
  try { window.localStorage.setItem(KEY, JSON.stringify(j)); } catch { /* stockage plein ou bloqué */ }
}

let current: { p: string; at: number; active: number; since: number | null } | null = null;

/** Temps réellement passé sur la page (onglet visible), enregistré dans le journal. */
function flushPage() {
  if (!current || !visitAllowed()) return;
  const now = Date.now();
  const s = Math.round((current.active + (current.since ? now - current.since : 0)) / 1000);
  const j = read();
  const last = j?.pages.findLast((x) => x.at === current!.at && x.p === current!.p);
  if (j && last) { last.s = Math.min(s, 3600); write(j); }
}

/** À chaque page affichée. */
export function recordPage(path: string) {
  if (typeof window === 'undefined' || !visitAllowed()) return;
  flushPage();
  const now = Date.now();
  let j = read();
  if (!j || now - j.lastAt > SESSION_GAP_MS) {
    // Nouvelle visite : on note d'où elle vient.
    const a = captureAttribution();
    j ??= { v: 1, firstAt: now, lastAt: now, visits: 0, sources: [], pages: [], events: [] };
    j.visits += 1;
    j.sources.push({ at: now, label: sourceLabel(a), campaign: a.utmCampaign, landing: a.landing });
  }
  j.lastAt = now;
  j.pages.push({ p: path.slice(0, 120), at: now });
  write(j);
  current = { p: path.slice(0, 120), at: now, active: 0, since: document.visibilityState === 'visible' ? now : null };
}

export function recordEvent(label: string) {
  if (typeof window === 'undefined' || !visitAllowed()) return;
  const j = read();
  if (!j) return;
  const now = Date.now();
  const prev = j.events[j.events.length - 1];
  if (prev && prev.e === label && now - prev.at < 5000) return; // double clic
  j.events.push({ e: label.slice(0, 100), at: now });
  j.lastAt = now;
  write(j);
}

/** Suivi du temps actif (onglet visible) et sauvegarde en quittant. */
export function watchVisibility() {
  const on = () => {
    if (!current) return;
    if (document.visibilityState === 'visible') current.since = Date.now();
    else { if (current.since) current.active += Date.now() - current.since; current.since = null; flushPage(); }
  };
  document.addEventListener('visibilitychange', on);
  window.addEventListener('pagehide', flushPage);
  return () => { document.removeEventListener('visibilitychange', on); window.removeEventListener('pagehide', flushPage); };
}

/** Appareil, calculé au moment de l'envoi (rien n'est stocké). */
function device() {
  const coarse = window.matchMedia?.('(pointer: coarse)').matches;
  const w = window.screen?.width ?? window.innerWidth;
  return {
    type: coarse ? (Math.min(w, window.screen?.height ?? w) >= 600 ? 'Tablette' : 'Mobile') : 'Ordinateur',
    screen: `${window.screen?.width ?? 0}×${window.screen?.height ?? 0}`,
    lang: navigator.language?.slice(0, 12) ?? '',
  };
}

/** Données jointes à une demande, si et seulement si le visiteur a accepté. */
export function visitPayload(): string | null {
  if (typeof window === 'undefined' || !visitAllowed()) return null;
  flushPage();
  const j = read();
  return JSON.stringify({ journal: j, device: device() }).slice(0, 12_000);
}
