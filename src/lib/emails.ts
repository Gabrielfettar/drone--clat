import { site } from '@/config/site';
import { clientType, priority, type Lead } from '@/lib/lead';
import { sourceLabel } from '@/lib/attribution';
import type { ContactRequest } from '@/lib/requests';

/** Modèles d'e-mails du site : gabarit commun (tableaux, styles en ligne, sans image distante) lisible partout. */
export const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

const INK = '#0a1f37', BLUE = '#0071c2', LINE = '#dce3ea', MUTED = '#52657a', MIST = '#f3f6f9';
const FONT = "font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";

function layout(preheader: string, body: string) {
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${esc(site.name)}</title></head>
<body style="margin:0;padding:0;background:${MIST};${FONT};color:${INK}">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${esc(preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${MIST}"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border:1px solid ${LINE};border-radius:12px;overflow:hidden">
<tr><td style="background:${INK};padding:20px 28px;color:#ffffff;font-size:18px;font-weight:800;letter-spacing:0.04em;text-transform:uppercase">Drone <span style="color:#5cc0ff">Éclat</span></td></tr>
<tr><td style="padding:28px;font-size:16px;line-height:1.55">${body}</td></tr>
<tr><td style="padding:18px 28px;border-top:1px solid ${LINE};font-size:13px;line-height:1.5;color:${MUTED}">${esc(site.name)} · ${esc(site.tagline)}<br><a href="mailto:${esc(site.email.value)}" style="color:${BLUE}">${esc(site.email.value)}</a> · <a href="${esc(site.url)}" style="color:${BLUE}">${esc(new URL(site.url).hostname)}</a></td></tr>
</table></td></tr></table></body></html>`;
}

function table(rows: [string, string | number | undefined][]) {
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;font-size:15px">${rows
    .filter(([, v]) => v !== undefined && v !== '')
    .map(([k, v]) => `<tr><th align="left" valign="top" style="padding:8px 12px 8px 0;border-bottom:1px solid ${LINE};color:${MUTED};font-weight:600;width:38%">${esc(k)}</th><td valign="top" style="padding:8px 0;border-bottom:1px solid ${LINE}">${esc(String(v)).replace(/\n/g, '<br>')}</td></tr>`).join('')}</table>`;
}

const h = (t: string) => `<h1 style="margin:0 0 12px;font-size:22px;line-height:1.2;color:${INK}">${esc(t)}</h1>`;
const h2 = (t: string) => `<h2 style="margin:24px 0 8px;font-size:16px;color:${INK}">${esc(t)}</h2>`;

/** Notification interne : nouvelle demande reçue. */
export function leadNotificationEmail(l: Lead, id: string, notes: string[]) {
  const html = layout(`${l.service} · ${l.postalCode} ${l.city}`, `${h(`Nouvelle demande ${id}`)}
<p style="margin:0 0 16px;color:${MUTED}">Priorité ${esc(priority(l))} · ${esc(clientType(l))}. Répondre à cet e-mail écrit directement au prospect.</p>
${table([
  ['Nom', l.name], ['Téléphone', l.phone], ['E-mail', l.email], ['Commune', `${l.postalCode} ${l.city}`], ['Adresse', l.address],
  ['Intervention', l.service], ['Bâtiment', l.building], ['Surface', l.surface ? `${l.surface} m² (estimation du client)` : 'non précisée'],
  ['Matériau', l.material], ['Hauteur', l.height], ['État', l.condition], ['Accès', l.access], ['Message', l.message],
])}
${h2('Origine de la demande')}
${table([['Source', sourceLabel(l)], ['Campagne', l.utmCampaign], ['Mot-clé', l.utmTerm], ['Page d’entrée', l.landing], ['Page du formulaire', l.source]])}
${h2('Diagnostic préliminaire automatique')}
<ul style="margin:0;padding-left:20px">${notes.map((n) => `<li style="margin-bottom:6px">${esc(n)}</li>`).join('')}</ul>`);
  return { subject: `[Devis ${id}] ${l.service} · ${l.postalCode} ${l.city}`, html };
}

/** Accusé de réception envoyé au prospect : référence du dossier et récapitulatif de sa demande. */
export function leadConfirmationEmail(l: Lead, id: string, photos: number) {
  const html = layout(`Votre demande ${id} est bien enregistrée.`, `${h('Nous avons bien reçu votre demande.')}
<p style="margin:0 0 16px">Bonjour ${esc(l.name)},</p>
<p style="margin:0 0 16px">Merci de votre confiance. Votre dossier porte la référence <strong style="font-family:Menlo,Consolas,monospace">${esc(id)}</strong>. Nous étudions vos informations et revenons vers vous sous 48 h ouvrées, par téléphone ou par e-mail.</p>
${h2('Récapitulatif de votre demande')}
${table([
  ['Intervention', l.service], ['Bâtiment', l.building], ['Commune', `${l.postalCode} ${l.city}`], ['Adresse', l.address],
  ['Surface estimée', l.surface ? `${l.surface} m² (à confirmer lors de l’étude)` : undefined], ['Matériau', l.material], ['Hauteur', l.height], ['État', l.condition], ['Accès', l.access],
  ['Photos jointes', photos ? String(photos) : 'aucune'], ['Votre message', l.message], ['Téléphone', l.phone],
])}
${h2('Et maintenant ?')}
<ol style="margin:0;padding-left:20px"><li style="margin-bottom:6px">Nous vérifions la faisabilité à partir de vos informations${photos ? ' et de vos photos' : ''}.</li><li style="margin-bottom:6px">Nous vous rappelons si une précision est nécessaire.</li><li>Vous recevez une proposition écrite, gratuite et sans engagement.</li></ol>
<p style="margin:20px 0 0">Une photo à ajouter ou une précision à donner ? Répondez simplement à cet e-mail en rappelant votre référence.</p>
<p style="margin:20px 0 0;font-size:13px;color:${MUTED}">Vous recevez ce message parce qu’une demande d’étude a été envoyée depuis notre site avec cette adresse. Si ce n’est pas vous, répondez-nous et nous supprimerons la demande. Vos données ne servent qu’à traiter cette demande : <a href="${esc(new URL('/confidentialite/', site.url).toString())}" style="color:${BLUE}">politique de confidentialité</a>.</p>`);
  return { subject: `Votre demande ${id} est bien reçue · ${site.name}`, html };
}

/* ---------- Appels à l'action courts (brochure, rappel, rendez-vous, message) ---------- */

type Req = ContactRequest;
const fullName = (r: Req) => [r.firstName, r.lastName].filter(Boolean).join(' ');
const btn = (href: string, label: string) => `<a href="${esc(href)}" style="display:inline-block;background:${BLUE};color:#ffffff;text-decoration:none;font-weight:700;padding:14px 22px;border-radius:8px">${esc(label)}</a>`;

/** Envoi de la brochure au visiteur (le PDF est joint, le lien sert de secours). */
export function brochureEmail(r: Req, id: string) {
  const link = new URL(site.brochure.path, site.url).toString();
  const html = layout('Votre brochure Drone Éclat, en pièce jointe.', `${h(`Votre brochure, ${r.firstName}.`)}
<p style="margin:0 0 16px">Merci de votre intérêt. Vous trouverez la brochure Drone Éclat en pièce jointe : la méthode, ce que nous nettoyons, le déroulé d’un chantier et la zone d’intervention.</p>
<p style="margin:0 0 24px">${btn(link, 'Ouvrir la brochure')}</p>
${h2('Et pour votre toit ?')}
<p style="margin:0 0 16px">Envoyez-nous trois photos de votre toiture en répondant à cet e-mail : nous vous faisons une étude gratuite, sans déplacement et sans engagement.</p>
<p style="margin:0 0 0">${btn(new URL('/contact/', site.url).toString(), 'Demander mon étude gratuite')}</p>
<p style="margin:24px 0 0;font-size:13px;color:${MUTED}">Référence ${esc(id)}. Vous recevez ce message parce que la brochure a été demandée sur notre site avec cette adresse. Vos coordonnées servent uniquement à vous recontacter au sujet de votre projet : <a href="${esc(new URL('/confidentialite/', site.url).toString())}" style="color:${BLUE}">politique de confidentialité</a>.</p>`);
  return { subject: `Votre brochure ${site.name}`, html };
}

/** Accusé de réception d'un rappel, d'un rendez-vous ou d'un message. */
export function requestAckEmail(r: Req, id: string, promise?: string) {
  const day = r.kind === 'rdv' ? new Date(`${r.apptDate}T12:00:00Z`).toLocaleDateString('fr-FR', { timeZone: 'Europe/Paris', weekday: 'long', day: 'numeric', month: 'long' }) : '';
  const lines: Record<string, string> = {
    rappel: promise ?? 'Nous vous rappelons très vite.',
    rdv: `Vous avez demandé : ${r.kind === 'rdv' ? `${r.apptType.toLowerCase()} le ${day}, ${r.apptSlot.toLowerCase()}` : ''}. Nous vous appelons pour confirmer le créneau.`,
    message: 'Nous avons bien reçu votre message et vous répondons sous 24 h ouvrées.',
  };
  const html = layout(lines[r.kind] ?? '', `${h(`C’est noté, ${r.firstName}.`)}
<p style="margin:0 0 16px">${esc(lines[r.kind] ?? '')}</p>
${r.kind === 'message' ? `${h2('Votre message')}<p style="margin:0 0 16px;white-space:pre-wrap;color:${MUTED}">${esc(r.message)}</p>` : ''}
<p style="margin:0">Une précision ? Répondez simplement à cet e-mail.</p>
<p style="margin:24px 0 0;font-size:13px;color:${MUTED}">Référence ${esc(id)} · <a href="${esc(new URL('/confidentialite/', site.url).toString())}" style="color:${BLUE}">politique de confidentialité</a>.</p>`);
  return { subject: `${r.kind === 'rdv' ? 'Votre demande de rendez-vous' : r.kind === 'message' ? 'Votre message' : 'Votre demande de rappel'} · ${site.name}`, html };
}

/** Notification interne d'une demande courte. */
export function requestNotificationEmail(r: Req, id: string, extra: [string, string | undefined][] = []) {
  const kind = { brochure: 'Brochure demandée', rappel: '⚡ RAPPEL SOUS 15 MIN', rdv: 'Rendez-vous demandé', message: 'Message reçu' }[r.kind];
  const rows: [string, string | undefined][] = [
    ['Nom', fullName(r)], ['Téléphone', 'phone' in r ? r.phone || undefined : undefined], ['E-mail', 'email' in r ? r.email : undefined],
    ['Code postal', 'postalCode' in r ? r.postalCode || undefined : undefined], ['Commune', 'city' in r ? r.city || undefined : undefined],
    ...(r.kind === 'rdv' ? [['Rendez-vous', `${r.apptType}, ${r.apptDate}, ${r.apptSlot}`] as [string, string]] : []),
    ...(r.kind === 'message' ? [['Message', r.message] as [string, string]] : []),
    ...extra,
  ];
  const html = layout(`${kind} · ${fullName(r)}`, `${h(`${kind} · ${id}`)}${table(rows)}`);
  return { subject: `[${kind}] ${fullName(r)}${'phone' in r && r.phone ? ` · ${r.phone}` : ''}`, html };
}
