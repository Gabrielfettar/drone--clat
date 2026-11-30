/**
 * Origine de la visite (campagne, moteur, page d'entrée), lue une seule fois à l'arrivée sur le site.
 * Gardée en mémoire vive uniquement : rien n'est écrit sur l'appareil du visiteur (ni cookie, ni stockage),
 * donc aucun consentement n'est requis. Elle est jointe à la demande de devis si le visiteur en envoie une.
 */
export type Attribution = {
  utmSource?: string; utmMedium?: string; utmCampaign?: string; utmTerm?: string; utmContent?: string;
  clickId?: string; landing?: string; referrer?: string;
};

let captured: Attribution | null = null;
const cut = (s: string | null | undefined, n = 120) => (s ? s.slice(0, n) : undefined);

export function captureAttribution(): Attribution {
  if (captured || typeof window === 'undefined') return captured ?? {};
  const q = new URLSearchParams(window.location.search);
  let ref: string | undefined;
  try { const r = document.referrer && new URL(document.referrer); if (r && r.origin !== window.location.origin) ref = r.hostname; } catch { /* référent illisible */ }
  captured = {
    utmSource: cut(q.get('utm_source')), utmMedium: cut(q.get('utm_medium')), utmCampaign: cut(q.get('utm_campaign')),
    utmTerm: cut(q.get('utm_term')), utmContent: cut(q.get('utm_content')),
    // On retient seulement le type de clic publicitaire, pas l'identifiant lui-même.
    clickId: q.get('gclid') || q.get('gbraid') || q.get('wbraid') ? 'google-ads' : q.get('fbclid') ? 'meta' : q.get('msclkid') ? 'microsoft-ads' : undefined,
    landing: cut(window.location.pathname, 200),
    referrer: cut(ref),
  };
  return captured;
}

/** Libellé lisible de la source, pour le CRM et les e-mails. */
export function sourceLabel(a: Attribution): string {
  if (a.clickId === 'google-ads') return 'Google Ads';
  if (a.clickId === 'meta') return 'Meta Ads';
  if (a.clickId === 'microsoft-ads') return 'Microsoft Ads';
  if (a.utmSource) return [a.utmSource, a.utmMedium].filter(Boolean).join(' / ');
  if (a.referrer) return /google\.|bing\.|duckduckgo|qwant|ecosia|yahoo\./.test(a.referrer) ? `Recherche (${a.referrer})` : /chatgpt|openai|perplexity|claude\.ai|copilot|gemini/.test(a.referrer) ? `Assistant IA (${a.referrer})` : `Lien depuis ${a.referrer}`;
  return 'Accès direct';
}
