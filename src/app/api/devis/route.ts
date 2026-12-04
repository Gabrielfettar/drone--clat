import { NextResponse } from 'next/server';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { leadSchema, preliminaryNotes, clientType, priority, ATTRIBUTION_FIELDS, type Lead } from '@/lib/lead';
import { leadNotificationEmail, leadConfirmationEmail } from '@/lib/emails';
import { sourceLabel } from '@/lib/attribution';
import { checkFiles, type CheckedFile } from '@/lib/files';
import { rateLimit } from '@/lib/rate-limit';
import { sendLeadConversion } from '@/lib/meta-capi';
import { buildVisitReport, type VisitReport } from '@/lib/visit-report';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MIN_FILL_MS = 4000; // un humain met plus de 4 s à remplir le parcours

function ref() {
  const d = new Date();
  return `DE-${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
}
/** Google Sheets (back-office) via l'application Web Apps Script, voir integrations/google-sheets/. */
async function toSheet(l: Lead, id: string, notes: string[], files: CheckedFile[]) {
  const url = process.env.GOOGLE_SHEETS_WEBHOOK_URL, secret = process.env.LEADS_WEBHOOK_SECRET;
  if (!url || !secret) return false;
  const { consent: _c, ...fields } = l; void _c;
  const r = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      secret,
      lead: { ...fields, ref: id, receivedAt: new Date().toISOString(), clientType: clientType(l), priority: priority(l), notes, acquisition: sourceLabel(l) },
      photos: files.map((f) => ({ name: f.name, type: f.type, data: f.data.toString('base64') })),
    }),
    redirect: 'follow',
    signal: AbortSignal.timeout(25000),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.ok) throw new Error(`sheets ${r.status} ${j.error ?? ''}`);
  return true;
}

/** CRM Drone Éclat (dossier crm/ du dépôt) : la demande arrive directement sur la fiche prospect. */
async function toCrm(l: Lead, id: string, notes: string[], visit: VisitReport | null) {
  const url = process.env.CRM_INBOUND_URL, secret = process.env.CRM_INBOUND_SECRET;
  if (!url || !secret) return false;
  const { consent: _c, ...fields } = l; void _c;
  const r = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-inbound-secret': secret },
    body: JSON.stringify({ lead: { ...fields, ...visit?.fields, ref: id, receivedAt: new Date().toISOString(), clientType: clientType(l), priority: priority(l), notes, acquisition: sourceLabel(l) } }),
    signal: AbortSignal.timeout(20000),
  });
  if (!r.ok) throw new Error(`crm ${r.status}`);
  return true;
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

/** Notification interne. Répondre à l'e-mail écrit au prospect. */
async function toEmail(l: Lead, id: string, notes: string[], files: CheckedFile[], visit: VisitReport | null) {
  const key = process.env.RESEND_API_KEY, to = process.env.LEAD_TO_EMAIL, from = process.env.LEAD_FROM_EMAIL;
  if (!key || !to || !from) return false;
  const m = leadNotificationEmail(l, id, [...notes, ...(visit?.lines ?? []).filter(([, v]) => v).map(([k, v]) => `${k} : ${v}`)]);
  await resend({ from, to: to.split(',').map((s) => s.trim()), reply_to: l.email, subject: m.subject, html: m.html, attachments: files.map((f) => ({ filename: f.name, content: f.data.toString('base64') })) });
  return true;
}

/**
 * Accusé de réception au prospect (référence + récapitulatif). Envoyé après la transmission de la demande ;
 * un échec ici ne fait jamais échouer la demande. Désactivable avec LEAD_CONFIRMATION=off.
 */
async function confirmToProspect(l: Lead, id: string, photos: number, via: string) {
  const m = leadConfirmationEmail(l, id, photos);
  if (via === 'local') {
    await writeFile(path.join(process.cwd(), '.leads', id, 'confirmation.html'), m.html).catch(() => {});
    return 'local';
  }
  const from = process.env.LEAD_FROM_EMAIL;
  if (!process.env.RESEND_API_KEY || !from || process.env.LEAD_CONFIRMATION === 'off') return 'non-configuré';
  try {
    await resend({ from, to: [l.email], reply_to: process.env.LEAD_REPLY_TO || process.env.LEAD_TO_EMAIL?.split(',')[0].trim(), subject: m.subject, html: m.html, headers: { 'X-Entity-Ref-ID': id } });
    return 'envoyé';
  } catch (e) {
    console.error(`[devis] ${id} accusé de réception en échec: ${(e as Error).message}`);
    return 'échec';
  }
}

/** Envoie la demande vers chaque canal configuré. Succès si au moins un canal l'a reçue. */
async function deliver(l: Lead, id: string, files: CheckedFile[], visit: VisitReport | null) {
  const notes = preliminaryNotes(l);
  const channels = ['sheet', 'email', 'crm'] as const;
  const results = await Promise.allSettled([toSheet(l, id, notes, files), toEmail(l, id, notes, files, visit), toCrm(l, id, notes, visit)]);
  const via = channels.filter((_, k) => results[k].status === 'fulfilled' && (results[k] as PromiseFulfilledResult<boolean>).value);
  results.forEach((r, k) => { if (r.status === 'rejected') console.error(`[devis] ${id} canal ${channels[k]} en échec: ${(r.reason as Error).message}`); });
  if (via.length) return via.join('+');
  if (process.env.NODE_ENV !== 'production' || process.env.LEAD_LOCAL_SINK === '1') {
    // Développement : la demande est enregistrée localement pour pouvoir tester le parcours de bout en bout.
    const dir = path.join(process.cwd(), '.leads', id);
    await mkdir(dir, { recursive: true });
    await writeFile(path.join(dir, 'demande.json'), JSON.stringify({ id, receivedAt: new Date().toISOString(), clientType: clientType(l), priority: priority(l), lead: l, notes, visit: visit?.fields }, null, 2));
    for (const f of files) await writeFile(path.join(dir, f.name), f.data);
    return 'local';
  }
  throw new Error(results.some((r) => r.status === 'rejected') ? 'all-channels-failed' : 'not-configured');
}

export async function POST(req: Request) {
  const ip = (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim() || 'local';
  if (!rateLimit(ip, Number(process.env.RATE_LIMIT_MAX) || 5)) return NextResponse.json({ ok: false, error: 'Trop de demandes envoyées. Réessayez dans quelques minutes.' }, { status: 429 });

  const len = Number(req.headers.get('content-length') ?? 0);
  if (len > 45 * 1024 * 1024) return NextResponse.json({ ok: false, error: 'Envoi trop volumineux.' }, { status: 413 });

  let form: FormData;
  try { form = await req.formData(); } catch { return NextResponse.json({ ok: false, error: 'Requête invalide.' }, { status: 400 }); }

  // Anti-spam : champ piège invisible + temps de remplissage minimal. Réponse neutre pour ne pas renseigner les robots.
  // La durée est mesurée par le navigateur (_e) : comparer son horloge à celle du serveur ferait perdre en silence
  // les demandes des appareils mal réglés. _t (heure de début) reste accepté pour les anciens clients.
  const elapsedRaw = form.get('_e'), started = Number(form.get('_t') ?? 0);
  const elapsed = elapsedRaw !== null ? Number(elapsedRaw) : started ? Date.now() - started : NaN;
  if (String(form.get('website') ?? '') !== '' || !Number.isFinite(elapsed) || elapsed < MIN_FILL_MS) {
    return NextResponse.json({ ok: true, ref: ref() });
  }

  const raw = Object.fromEntries(
    ['building', 'service', 'surface', 'material', 'height', 'condition', 'access', 'postalCode', 'city', 'address', 'name', 'phone', 'email', 'message', 'source', 'consent', ...ATTRIBUTION_FIELDS]
      .map((k) => [k, form.get(k) ?? undefined])
      .filter(([, v]) => v !== undefined && v !== ''),
  );
  const parsed = leadSchema.safeParse(raw);
  if (!parsed.success) {
    const fields = Object.fromEntries(parsed.error.issues.map((i) => [String(i.path[0]), i.message]));
    return NextResponse.json({ ok: false, error: 'Certains champs sont à corriger.', fields }, { status: 422 });
  }
  const files = await checkFiles(form.getAll('photos').filter((f): f is File => typeof f !== 'string'));
  if (!files.ok) return NextResponse.json({ ok: false, error: files.error, fields: { photos: files.error } }, { status: 422 });

  const id = ref();
  try {
    // Accord « suivi de visite » : ville approximative (par l'adresse IP, calculée ici) et parcours sur le site.
    const visit = buildVisitReport(form.get('_visit'), ip, req.headers.get('user-agent') ?? '');
    const via = await deliver(parsed.data, id, files.files, visit);
    const l = parsed.data;
    const [ack, meta] = await Promise.all([
      confirmToProspect(l, id, files.files.length, via),
      form.get('_ads') === '1' ? sendLeadConversion({ eventId: id, email: l.email, phone: l.phone, postalCode: l.postalCode, city: l.city, service: l.service, ip, req }) : Promise.resolve('sans accord'),
    ]);
    console.info(`[devis] ${id} reçu (${via}, ${files.files.length} photo(s), accusé ${ack}, Meta ${meta})`); // aucune donnée personnelle dans les logs
    return NextResponse.json({ ok: true, ref: id, ack: ack === 'envoyé' });
  } catch (e) {
    console.error(`[devis] ${id} échec d'envoi: ${(e as Error).message}`);
    return NextResponse.json({ ok: false, error: 'La demande n’a pas pu être transmise. Réessayez, ou écrivez-nous directement.' }, { status: 503 });
  }
}
