/**
 * Calculs des devis, sans accès à la base (testés dans quote-math.test.ts).
 * Tous les montants sont en centimes d'euro, arrondis à chaque ligne puis au total.
 */

export type LineInput = { quantity: number; unitPriceCents: number; discountPct?: number };
export type Totals = { lines: number[]; subtotalHtCents: number; discountCents: number; totalHtCents: number; totalVatCents: number; totalTtcCents: number };

/** Taux de TVA proposés. 0 = franchise en base (art. 293 B du CGI). */
export const VAT_RATES = [20, 10, 5.5, 0] as const;

const pct = (v: number | undefined) => Math.min(100, Math.max(0, Number(v) || 0));

export function lineTotalCents(l: LineInput) {
  const raw = (Number(l.quantity) || 0) * (Math.round(Number(l.unitPriceCents)) || 0);
  return Math.round(raw * (1 - pct(l.discountPct) / 100));
}

export function computeTotals(lines: LineInput[], discountPct: number, vatRate: number): Totals {
  const totals = lines.map(lineTotalCents);
  const subtotalHtCents = totals.reduce((s, v) => s + v, 0);
  const discountCents = Math.round(subtotalHtCents * pct(discountPct) / 100);
  const totalHtCents = subtotalHtCents - discountCents;
  const totalVatCents = Math.round(totalHtCents * (Number(vatRate) || 0) / 100);
  return { lines: totals, subtotalHtCents, discountCents, totalHtCents, totalVatCents, totalTtcCents: totalHtCents + totalVatCents };
}

/** « 1 234,50 € » (espace insécable fine remplacée par une espace normale pour le PDF). */
export function euros(cents: number) {
  return (cents / 100).toLocaleString("fr-FR", { style: "currency", currency: "EUR" }).replace(/[  ]/g, " ");
}

/** Saisie « 12,5 » ou « 12.50 » → centimes. */
export function parseEurosToCents(v: string | number) {
  const n = typeof v === "number" ? v : Number(String(v).replace(/\s/g, "").replace(",", "."));
  return Number.isFinite(n) ? Math.round(n * 100) : 0;
}

export function quoteNumber(year: number, seq: number) {
  return `DEV-${year}-${String(seq).padStart(4, "0")}`;
}

/** Un devis envoyé ne s'accepte plus après sa date de validité (fin de journée). */
export function isExpired(validUntil: Date, now = new Date()) {
  const end = new Date(validUntil);
  end.setHours(23, 59, 59, 999);
  return now > end;
}
