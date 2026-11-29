/**
 * Valorisation indicative d'une opportunité à partir de la surface et des prestations.
 * Les tarifs ne sont PAS codés en dur : ils se règlent par variables d'environnement
 * (€ HT par m²). Tant qu'ils ne sont pas réglés, la valeur reste à 0 et l'opportunité
 * est marquée « à chiffrer » : on n'invente jamais un prix.
 */
const RATE_ENV: { match: RegExp; env: string }[] = [
  { match: /toit|démouss|demouss/i, env: "PRICE_M2_ROOF" },
  { match: /façade|facade/i, env: "PRICE_M2_FACADE" },
  { match: /bardage/i, env: "PRICE_M2_CLADDING" },
  { match: /panneau|solaire|photovolta/i, env: "PRICE_M2_SOLAR" },
];

function rate(service: string): number | null {
  const hit = RATE_ENV.find((r) => r.match.test(service));
  const v = hit ? Number(process.env[hit.env]) : NaN;
  return Number.isFinite(v) && v > 0 ? v : null;
}

export function surfaceEstimate(input: { services?: string[] | null; surfaceM2?: number | null }) {
  const surface = input.surfaceM2 && input.surfaceM2 > 0 ? Math.round(input.surfaceM2) : null;
  const services = (input.services ?? []).filter(Boolean);
  const rates = services.map((s) => ({ service: s, rate: rate(s) })).filter((r): r is { service: string; rate: number } => r.rate !== null);
  const minimum = Number(process.env.PRICE_MINIMUM) > 0 ? Number(process.env.PRICE_MINIMUM) : 0;
  if (!surface || !rates.length) {
    return { value: 0, label: !surface ? "Surface inconnue : à chiffrer" : "Tarifs au m² non réglés : à chiffrer", priced: false };
  }
  const raw = rates.reduce((sum, r) => sum + r.rate * surface, 0);
  const value = Math.round(Math.max(raw, minimum));
  return {
    value,
    priced: true,
    label: `${rates.map((r) => `${r.service} : ${surface} m² × ${r.rate} €`).join(" + ")}${value > raw ? ` (minimum ${minimum} €)` : ""}`,
  };
}
