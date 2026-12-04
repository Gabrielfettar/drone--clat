import { NextResponse } from 'next/server';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { requestSchema, REQUEST_FIELDS, callbackPromise, KIND_LABEL, type ContactRequest } from '@/lib/requests';
import { ATTRIBUTION_FIELDS } from '@/lib/lead';
import { brochureEmail, requestAckEmail, requestNotificationEmail } from '@/lib/emails';
import { sourceLabel } from '@/lib/attribution';
import { rateLimit } from '@/lib/rate-limit';
import { sendLeadConversion } from '@/lib/meta-capi';
import { site } from '@/config/site';
import { buildVisitReport } from '@/lib/visit-report';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/**
 * Appels à l'action courts : brochure, rappel sous 15 min, rendez-vous, message.
 * Chaque demande part dans le CRM (même point d'entrée que les devis, avec un champ `kind`).
 * La brochure est envoyée par la boîte mail intégrée au CRM ; Resend (si configuré) ne sert
 * que de secours, et pour la notification interne et les accusés de réception.
 */
const MIN_FILL_MS = 2500;

function ref() {
  const d = new Date();
  return `DE-${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
}

async function resend(payload: Record<string, unknown>) {
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(15000),
  });
  if (!r.ok) throw new Error(`resend ${r.status}`);
}
const mailReady = () => Boolean(process.env.RESEND_API_KEY && process.env.LEAD_FROM_EMAIL);
const replyTo = () => process.env.LEAD_REPLY_TO || process.env.LEAD_TO_EMAIL?.split(',')[0].trim() || site.email.value;

let brochureCache: string | null = null;
async function brochureBase64() {
  brochureCache ??= (await readFile(path.join(process.cwd(), 'public', site.brochure.path))).toString('base64');
  return brochureCache;
}

/** Secours : brochure envoyée par Resend si le CRM n'a pas pu l'envoyer. */
async function sendBrochure(r: ContactRequest, id: string) {
  if (r.kind !== 'brochure' || !mailReady()) return false;
  const m = brochureEmail(r, id);
  try {
    await resend({ from: process.env.LEAD_FROM_EMAIL, to: [r.email], reply_to: replyTo(), subject: m.subject, html: m.html, attachments: [{ filename: site.brochure.file, content: await brochureBase64() }], headers: { 'X-Entity-Ref-ID': id } });
    return true;
  } catch (e) {
    console.error(`[demande] ${id} brochure non envoyée: ${(e as Error).message}`);
    return false;
  }
}

/** Renvoie null si le CRM n'est pas configuré, sinon sa réponse (brochureSent : envoyée par la boîte du CRM). */
async function toCrm(r: ContactRequest, id: string, extra: Record<string, unknown>): Promise<{ brochureSent?: boolean } | null> {
  const url = process.env.CRM_INBOUND_URL, secret = process.env.CRM_INBOUND_SECRET;
  if (!url || !secret) return null;
  const { consent: _c, ...fields } = r; void _c;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-inbound-secret': secret },
    body: JSON.stringify({ lead: { ...fields, ...extra, name: [r.firstName, r.lastName].filter(Boolean).join(' '), ref: id, receivedAt: new Date().toISOString(), priority: r.kind === 'rappel' ? 'Haute' : 'Normale', acquisition: sourceLabel(r) } }),
    signal: AbortSignal.timeout(45000),
  });
  if (!res.ok) throw new Error(`crm ${res.status}`);
  return (await res.json().catch(() => ({}))) as { brochureSent?: boolean };
}

async function toTeam(r: ContactRequest, id: string, extra: [string, string | undefined][]) {
  const to = process.env.LEAD_TO_EMAIL;
  if (!mailReady() || !to) return false;
  const m = requestNotificationEmail(r, id, extra);
  await resend({ from: process.env.LEAD_FROM_EMAIL, to: to.split(',').map((s) => s.trim()), reply_to: 'email' in r && r.email ? r.email : undefined, subject: m.subject, html: m.html });
  return true;
}

async function ack(r: ContactRequest, id: string, promise?: string) {
  if (r.kind === 'brochure' || !('email' in r) || !r.email || !mailReady() || process.env.LEAD_CONFIRMATION === 'off') return;
  const m = requestAckEmail(r, id, promise);
  await resend({ from: process.env.LEAD_FROM_EMAIL, to: [r.email], reply_to: replyTo(), subject: m.subject, html: m.html }).catch((e) => console.error(`[demande] ${id} accusé en échec: ${(e as Error).message}`));
}

export async function POST(req: Request) {
  const ip = (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim() || 'local';
  if (!rateLimit(`demande:${ip}`, Number(process.env.RATE_LIMIT_MAX) || 6)) return NextResponse.json({ ok: false, error: 'Trop de demandes envoyées. Réessayez dans quelques minutes.' }, { status: 429 });

  let form: FormData;
  try { form = await req.formData(); } catch { return NextResponse.json({ ok: false, error: 'Requête invalide.' }, { status: 400 }); }

  // Anti-spam : champ piège invisible + durée de remplissage mesurée par le navigateur.
  const elapsed = Number(form.get('_e') ?? NaN);
  if (String(form.get('website') ?? '') !== '' || !Number.isFinite(elapsed) || elapsed < MIN_FILL_MS) {
    return NextResponse.json({ ok: true, ref: ref(), sent: false });
  }

  const raw = Object.fromEntries(
    [...REQUEST_FIELDS, 'source', ...ATTRIBUTION_FIELDS].map((k) => [k, form.get(k) ?? undefined]).filter(([, v]) => v !== undefined && v !== ''),
  );
  const parsed = requestSchema.safeParse(raw);
  if (!parsed.success) {
    const fields = Object.fromEntries(parsed.error.issues.map((i) => [String(i.path[0]), i.message]));
    return NextResponse.json({ ok: false, error: 'Certains champs sont à corriger.', fields }, { status: 422 });
  }
  const r = parsed.data, id = ref();
  const promise = r.kind === 'rappel' ? callbackPromise() : undefined;

  // Le CRM enregistre le prospect et envoie la brochure depuis sa boîte mail intégrée.
  // Accord « suivi de visite » : ville approximative (par l'adresse IP, calculée ici) et parcours sur le site.
  const visit = buildVisitReport(form.get('_visit'), ip, req.headers.get('user-agent') ?? '');
  const extra: Record<string, unknown> = { ...(promise ? { callbackBy: promise.by.toISOString() } : {}), ...visit?.fields };
  let crm: { brochureSent?: boolean } | null = null, crmFailed = false;
  try { crm = await toCrm(r, id, extra); } catch (e) { crmFailed = true; console.error(`[demande] ${id} canal crm en échec: ${(e as Error).message}`); }
  const sent = crm?.brochureSent === true || (await sendBrochure(r, id));
  const team = await toTeam(r, id, [['Demande', KIND_LABEL[r.kind]], ['Rappel promis avant', promise?.by.toLocaleString('fr-FR', { timeZone: 'Europe/Paris', weekday: 'long', hour: '2-digit', minute: '2-digit' })], ['Brochure', r.kind === 'brochure' ? (sent ? 'envoyée par e-mail' : 'non envoyée, téléchargée sur le site') : undefined], ['Source', sourceLabel(r)], ...(visit?.lines ?? [])])
    .catch((e) => { console.error(`[demande] ${id} canal email en échec: ${(e as Error).message}`); return false; });
  let delivered = (crm !== null && !crmFailed) || team || sent;

  if (!delivered && (process.env.NODE_ENV !== 'production' || process.env.LEAD_LOCAL_SINK === '1')) {
    const dir = path.join(process.cwd(), '.leads', id);
    await mkdir(dir, { recursive: true });
    await writeFile(path.join(dir, 'demande.json'), JSON.stringify({ id, receivedAt: new Date().toISOString(), request: r, ...extra }, null, 2));
    delivered = true;
  }
  if (!delivered) {
    console.error(`[demande] ${id} aucun canal configuré`);
    // La brochure reste téléchargeable : le visiteur n'est jamais bloqué.
    if (r.kind !== 'brochure') return NextResponse.json({ ok: false, error: 'La demande n’a pas pu être transmise. Écrivez-nous directement par e-mail.' }, { status: 503 });
  }

  await Promise.all([
    ack(r, id, promise?.label),
    form.get('_ads') === '1' && 'email' in r && r.email ? sendLeadConversion({ eventId: id, email: r.email, phone: 'phone' in r ? r.phone || '' : '', postalCode: 'postalCode' in r ? r.postalCode || '' : '', city: '', service: KIND_LABEL[r.kind], ip, req }).catch(() => 'échec') : Promise.resolve(),
  ]);
  console.info(`[demande] ${id} ${r.kind} reçue (brochure par e-mail : ${sent ? 'oui' : 'non'})`);
  return NextResponse.json({ ok: true, ref: id, sent, promise: promise?.label, brochure: r.kind === 'brochure' ? site.brochure.path : undefined });
}
