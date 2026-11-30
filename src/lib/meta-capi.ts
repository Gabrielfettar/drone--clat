import { createHash } from 'node:crypto';

/**
 * API Conversions de Meta : envoie l'événement « Lead » depuis le serveur, en plus du Pixel du navigateur
 * (même event_id : Meta ne compte la conversion qu'une fois). Envoyé SEULEMENT si le visiteur a accepté
 * les cookies publicitaires (_ads=1), et si META_PIXEL_ID + META_CAPI_TOKEN sont définis.
 * E-mail et téléphone sont hachés (SHA-256) avant envoi, comme l'exige Meta.
 */

const sha = (s: string) => createHash('sha256').update(s).digest('hex');

export function normalizeEmail(e: string) {
  return e.trim().toLowerCase();
}

/** Téléphone au format international sans « + » ni espaces (06 12 34 56 78 → 33612345678). */
export function normalizePhoneFr(p: string) {
  let d = p.replace(/[^\d+]/g, '');
  if (d.startsWith('+')) d = d.slice(1);
  else if (d.startsWith('00')) d = d.slice(2);
  else if (d.startsWith('0')) d = `33${d.slice(1)}`;
  return d;
}

function cookie(header: string | null, name: string) {
  const m = (header ?? '').match(new RegExp(`(?:^|;\\s*)${name}=([^;]+)`));
  return m ? decodeURIComponent(m[1]).slice(0, 200) : undefined;
}

export type LeadConversion = { eventId: string; email: string; phone: string; postalCode?: string; city?: string; service?: string; ip?: string; req: Request };

export function leadEventPayload(c: LeadConversion, now = Date.now()) {
  const h = c.req.headers;
  const user_data: Record<string, unknown> = {
    em: [sha(normalizeEmail(c.email))],
    ph: [sha(normalizePhoneFr(c.phone))],
    country: [sha('fr')],
    ...(c.postalCode ? { zp: [sha(c.postalCode.trim())] } : {}),
    ...(c.city ? { ct: [sha(c.city.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z]/g, ''))] } : {}),
    ...(c.ip && c.ip !== 'local' ? { client_ip_address: c.ip } : {}),
    ...(h.get('user-agent') ? { client_user_agent: h.get('user-agent')!.slice(0, 400) } : {}),
  };
  const fbp = cookie(h.get('cookie'), '_fbp'), fbc = cookie(h.get('cookie'), '_fbc');
  if (fbp) user_data.fbp = fbp;
  if (fbc) user_data.fbc = fbc;
  return {
    data: [{
      event_name: 'Lead',
      event_time: Math.floor(now / 1000),
      event_id: c.eventId,
      action_source: 'website',
      event_source_url: (h.get('referer') ?? process.env.NEXT_PUBLIC_SITE_URL ?? '').slice(0, 500) || undefined,
      user_data,
      custom_data: { content_name: c.service ?? 'devis', currency: 'EUR' },
    }],
    ...(process.env.META_TEST_EVENT_CODE ? { test_event_code: process.env.META_TEST_EVENT_CODE } : {}),
  };
}

/** Jamais bloquant : une erreur est seulement notée dans les journaux. */
export async function sendLeadConversion(c: LeadConversion) {
  const pixel = process.env.META_PIXEL_ID || process.env.NEXT_PUBLIC_META_PIXEL_ID, token = process.env.META_CAPI_TOKEN;
  if (!pixel || !token) return 'non-configuré';
  try {
    const r = await fetch(`https://graph.facebook.com/${process.env.META_GRAPH_VERSION || 'v27.0'}/${encodeURIComponent(pixel)}/events`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(leadEventPayload(c)),
      signal: AbortSignal.timeout(8000),
    });
    if (!r.ok) throw new Error(`meta ${r.status}`);
    return 'envoyé';
  } catch (e) {
    console.error(`[devis] ${c.eventId} conversion Meta en échec: ${(e as Error).message}`);
    return 'échec';
  }
}
