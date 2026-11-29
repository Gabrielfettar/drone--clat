/** Normalization of contact fields typed by hand on a lead — pure, unit-tested. */

/** "linkedin.com/in/jean" → "https://www.linkedin.com/in/jean" ; null if not a LinkedIn URL. */
export function normalizeLinkedIn(raw: string) {
  const v = raw.trim();
  if (!v) return null;
  const m = v.match(/(?:https?:\/\/)?(?:[a-z]{2,3}\.)?linkedin\.com\/((?:in|company|pub)\/[^\s?#]+)/i);
  return m ? `https://www.linkedin.com/${m[1].replace(/\/+$/, "")}` : undefined; // undefined = invalid
}

/** "acme.fr" → "https://acme.fr" ; undefined if clearly not a URL. */
export function normalizeWebsite(raw: string) {
  const v = raw.trim();
  if (!v) return null;
  const url = /^https?:\/\//i.test(v) ? v : `https://${v}`;
  try {
    const u = new URL(url);
    return /\.[a-z]{2,}$/i.test(u.hostname) ? u.toString().replace(/\/$/, "") : undefined;
  } catch { return undefined; }
}

/**
 * SIREN/SIRET from what was pasted: a Pappers / annuaire URL, a SIRET or a
 * spaced SIREN ("947 352 373"). Returns { siren, siret } or undefined.
 */
export function parseCompanyId(raw: string): { siren: string; siret: string | null } | null | undefined {
  const v = raw.trim();
  if (!v) return null;
  const fromUrl = v.match(/(\d{14}|\d{9})(?:[/?#]|$)/);
  const digits = (/^https?:/i.test(v) && fromUrl ? fromUrl[1] : v.replace(/[\s.]/g, "")).replace(/\D/g, "");
  if (digits.length === 14) return { siren: digits.slice(0, 9), siret: digits };
  if (digits.length === 9) return { siren: digits, siret: null };
  return undefined;
}
