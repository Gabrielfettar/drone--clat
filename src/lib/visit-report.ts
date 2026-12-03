import { lookupCity, type VisitorGeo } from '@/lib/visitor-geo';
import { services } from '@/content/services';
import { cities } from '@/content/cities';
import type { VisitJournal } from '@/lib/visit';

/**
 * Transforme le journal de visite (envoyé avec une demande, après accord du visiteur) et son adresse IP
 * en informations lisibles pour le CRM et l'e-mail interne. L'adresse IP sert uniquement à trouver la ville
 * approximative : elle n'est ni transmise ni conservée.
 */
export type VisitReport = {
  geo: VisitorGeo | null;
  /** Champs plats envoyés au CRM (le point d'entrée n'accepte que du texte, des nombres et des listes de texte). */
  fields: Record<string, string | number | string[]>;
  /** Lignes pour l'e-mail interne. */
  lines: [string, string | undefined][];
};

const PAGE_LABELS: Record<string, string> = {
  '/': 'Accueil', '/contact/': 'Contact', '/realisations/': 'Réalisations', '/technologie/': 'Technologie', '/a-propos/': 'À propos',
  '/aides-tva/': 'Aides et TVA', '/zones-intervention/': 'Zones d’intervention', '/securite-reglementation/': 'Sécurité et réglementation',
  '/fournisseurs/': 'Fournisseurs', '/journal/': 'Journal', '/professionnels/entretien-batiments/': 'Professionnels', '/studio/': 'Studio',
  '/cookies/': 'Cookies', '/confidentialite/': 'Confidentialité', '/mentions-legales/': 'Mentions légales',
};
const norm = (p: string) => (p.endsWith('/') ? p : `${p}/`);

export function pageLabel(path: string) {
  const p = norm(path.split('?')[0]);
  if (PAGE_LABELS[p]) return PAGE_LABELS[p];
  const m = p.match(/^\/(services|villes|journal)\/([^/]+)\/$/);
  if (m?.[1] === 'services') return `Service : ${services.find((s) => s.slug === m[2])?.name ?? m[2]}`;
  if (m?.[1] === 'villes') return `Ville : ${cities.find((c) => c.slug === m[2])?.name ?? m[2]}`;
  if (m?.[1] === 'journal') return `Article : ${m[2].replace(/-/g, ' ')}`;
  return p;
}

const KIND: Record<string, string> = { brochure: 'brochure', rappel: 'rappel sous 15 min', rdv: 'rendez-vous', message: 'message', devis: 'demande d’étude' };
export function eventLabel(e: string) {
  const [name, ...rest] = e.split(':');
  const arg = rest.join(':');
  if (name === 'zone') return `A vérifié sa zone : ${arg}`;
  let m = name.match(/^cta_(\w+)_ouvert$/); if (m) return `A ouvert le formulaire ${KIND[m[1]] ?? m[1]}`;
  m = name.match(/^cta_(\w+)_envoye$/); if (m) return `A envoyé : ${KIND[m[1]] ?? m[1]}`;
  if (name === 'devis_start') return 'A commencé la demande d’étude';
  if (name === 'devis_etape') return `Demande d’étude, étape « ${arg} »`;
  if (name === 'devis_abandon') return `A quitté la demande d’étude à l’étape « ${arg} »`;
  if (name === 'devis_submit') return 'A envoyé la demande d’étude';
  if (name === 'phone_click') return 'A cliqué sur le numéro de téléphone';
  if (name === 'mailto_contact') return 'A cliqué sur l’adresse e-mail';
  if (name === 'brochure_download') return 'A téléchargé la brochure';
  // Les autres clics (boutons qui ouvrent un formulaire, envoi) sont déjà couverts par les lignes ci-dessus.
  return '';
}

/** Appareil d'après l'en-tête User-Agent (famille seulement, pas de version). */
export function deviceFromUa(ua: string) {
  const os = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Android/.test(ua) ? 'Android' : /Windows/.test(ua) ? 'Windows' : /Mac OS X|Macintosh/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : '';
  const browser = /Edg\//.test(ua) ? 'Edge' : /OPR\/|Opera/.test(ua) ? 'Opera' : /SamsungBrowser/.test(ua) ? 'Samsung Internet' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : '';
  return [os, browser].filter(Boolean).join(' · ');
}

const fmtDur = (s: number) => (s < 60 ? `${s} s` : s < 3600 ? `${Math.round(s / 60)} min` : `${Math.floor(s / 3600)} h ${Math.round((s % 3600) / 60)} min`);
const fmtDate = (t: number) => new Date(t).toLocaleString('fr-FR', { timeZone: 'Europe/Paris', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });

function parse(raw: unknown): { journal: VisitJournal | null; device: { type?: string; screen?: string; lang?: string } } | null {
  if (typeof raw !== 'string' || raw.length > 12_000) return null;
  try {
    const d = JSON.parse(raw) as { journal?: VisitJournal | null; device?: Record<string, unknown> };
    const j = d.journal && d.journal.v === 1 ? d.journal : null;
    const num = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) ? x : 0);
    const str = (x: unknown, n: number) => (typeof x === 'string' ? x.slice(0, n) : '');
    const journal: VisitJournal | null = j ? {
      v: 1, firstAt: num(j.firstAt), lastAt: num(j.lastAt), visits: Math.min(num(j.visits), 999),
      sources: (Array.isArray(j.sources) ? j.sources : []).slice(-10).map((s) => ({ at: num(s?.at), label: str(s?.label, 120), campaign: str(s?.campaign, 120) || undefined, landing: str(s?.landing, 200) || undefined })),
      pages: (Array.isArray(j.pages) ? j.pages : []).slice(-60).map((p) => ({ p: str(p?.p, 120), at: num(p?.at), s: p?.s === undefined ? undefined : Math.min(num(p.s), 3600) })),
      events: (Array.isArray(j.events) ? j.events : []).slice(-40).map((e) => ({ e: str(e?.e, 100), at: num(e?.at) })),
    } : null;
    const dev = d.device ?? {};
    return { journal, device: { type: str(dev.type, 20), screen: str(dev.screen, 20), lang: str(dev.lang, 12) } };
  } catch { return null; }
}

/** null si le visiteur n'a pas donné son accord (pas de champ _visit). */
export function buildVisitReport(raw: unknown, ip: string, ua: string): VisitReport | null {
  const d = parse(raw);
  if (!d) return null;
  const geo = lookupCity(ip);
  const j = d.journal;
  const device = [d.device.type, deviceFromUa(ua)].filter(Boolean).join(' · ');
  const fields: VisitReport['fields'] = { visitConsent: 'oui' };
  const lines: VisitReport['lines'] = [];

  if (geo) {
    Object.assign(fields, {
      visitorCity: geo.city, visitorRegion: geo.region, visitorDepartment: geo.department, visitorPostalCode: geo.postalCode,
      visitorLat: geo.lat, visitorLng: geo.lng, visitorDistanceKm: geo.distanceKm,
    });
    lines.push(['Ville estimée (connexion)', `${geo.city}${geo.department ? `, ${geo.department}` : ''} · ≈ ${geo.distanceKm} km de Compiègne`]);
  }
  if (device) { fields.visitDevice = device; lines.push(['Appareil', device]); }

  const summary: string[] = [];
  if (geo) summary.push(`Ville estimée d’après la connexion (approximative) : ${geo.city}${geo.department ? `, ${geo.department}` : ''}, ≈ ${geo.distanceKm} km de la base${geo.distanceKm > 200 ? ' (hors zone des 200 km)' : ''}.`);
  if (device) summary.push(`Appareil : ${device}${d.device.screen ? `, écran ${d.device.screen}` : ''}${d.device.lang ? `, langue ${d.device.lang}` : ''}.`);

  if (j) {
    const pages = j.pages.filter((p) => p.p);
    const seconds = pages.reduce((n, p) => n + (p.s ?? 0), 0);
    const interests = [...new Set(pages.map((p) => pageLabel(p.p)).filter((l) => /^(Service|Ville) : /.test(l)))];
    const zone = j.events.map((e) => e.e).filter((e) => e.startsWith('zone:')).map((e) => e.slice(5));
    Object.assign(fields, {
      visitCount: j.visits, visitFirstAt: new Date(j.firstAt).toISOString(), visitPageCount: pages.length, visitSeconds: seconds,
      visitInterests: interests.slice(0, 10), visitFirstSource: j.sources[0]?.label ?? '', ...(zone.length ? { visitZoneChecked: zone.slice(-3) } : {}),
    });
    const returning = j.visits > 1;
    summary.push(`${returning ? `${j.visits} visites` : '1 visite'} depuis le ${fmtDate(j.firstAt)} · ${pages.length} page${pages.length > 1 ? 's' : ''} vue${pages.length > 1 ? 's' : ''} · ${fmtDur(seconds)} sur le site.`);
    if (j.sources.length) summary.push(`Provenance : ${[...new Set(j.sources.map((s) => [s.label, s.campaign && `campagne « ${s.campaign} »`].filter(Boolean).join(', ')))].join(' puis ')}.`);
    if (interests.length) summary.push(`Intérêts : ${interests.map((l) => l.replace(/^(Service|Ville) : /, '')).join(', ')}.`);
    if (zone.length) summary.push(`Zone vérifiée par le visiteur : ${zone.join(' ; ')}.`);
    const journey = pages.slice(-25).map((p) => `• ${fmtDate(p.at)} ${pageLabel(p.p)}${p.s ? ` (${fmtDur(p.s)})` : ''}`);
    if (journey.length) summary.push(`Parcours${pages.length > 25 ? ' (25 dernières pages)' : ''} :\n${journey.join('\n')}`);
    const actions = j.events.map((e) => ({ ...e, label: eventLabel(e.e) })).filter((e) => e.label).slice(-15);
    if (actions.length) summary.push(`Actions :\n${actions.map((e) => `• ${fmtDate(e.at)} ${e.label}`).join('\n')}`);

    lines.push(['Visites', `${j.visits} · ${pages.length} pages · ${fmtDur(seconds)}`]);
    if (interests.length) lines.push(['Pages consultées', interests.join(', ')]);
    if (zone.length) lines.push(['Zone vérifiée', zone.join(' ; ')]);
  }
  fields.visitSummary = summary.join('\n');
  return { geo, fields, lines };
}
