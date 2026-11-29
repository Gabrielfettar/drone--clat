/**
 * Valorisation indicative d'une opportunité à partir de la surface et des prestations.
 *
 * Grille de base en deux paliers, réglée par variables d'environnement (€ HT) :
 *   PRICE_M2_SMALL (le m² sous le seuil), PRICE_M2_LARGE (le m² à partir du seuil),
 *   PRICE_LARGE_FROM_M2 (seuil, 100 m² par défaut), PRICE_MINIMUM (minimum par devis).
 * Aucun tarif n'est codé en dur : la grille sera fixée après l'étude de la concurrence.
 * Tant qu'aucun tarif n'est réglé, l'opportunité reste « à chiffrer ».
 * Un tarif propre à une prestation (PRICE_M2_ROOF, PRICE_M2_FACADE, PRICE_M2_CLADDING,
 * PRICE_M2_SOLAR) remplace la grille de base pour cette prestation.
 * Sans surface connue, l'opportunité reste « à chiffrer » : on n'invente pas de surface.
 */
export const PRICING_DEFAULTS = { smallRate: 0, largeRate: 0, largeFromM2: 100, minimum: 0 } as const;

const SERVICE_ENV: { match: RegExp; env: string }[] = [
  { match: /toit|démouss|demouss/i, env: "PRICE_M2_ROOF" },
  { match: /façade|facade/i, env: "PRICE_M2_FACADE" },
  { match: /bardage/i, env: "PRICE_M2_CLADDING" },
  { match: /panneau|solaire|photovolta/i, env: "PRICE_M2_SOLAR" },
];

/** Nombre ≥ 0 lu dans l'environnement, sinon la valeur par défaut. */
function envNumber(name: string, fallback: number) {
  const raw = process.env[name];
  if (raw === undefined || raw.trim() === "") return fallback;
  const v = Number(raw.replace(",", "."));
  return Number.isFinite(v) && v >= 0 ? v : fallback;
}

export function pricingGrid() {
  return {
    smallRate: envNumber("PRICE_M2_SMALL", PRICING_DEFAULTS.smallRate),
    largeRate: envNumber("PRICE_M2_LARGE", PRICING_DEFAULTS.largeRate),
    largeFromM2: envNumber("PRICE_LARGE_FROM_M2", PRICING_DEFAULTS.largeFromM2),
    minimum: envNumber("PRICE_MINIMUM", PRICING_DEFAULTS.minimum),
  };
}

function rate(service: string, surface: number, grid: ReturnType<typeof pricingGrid>) {
  const hit = SERVICE_ENV.find((r) => r.match.test(service));
  const specific = hit ? envNumber(hit.env, 0) : 0;
  if (specific > 0) return specific;
  return surface >= grid.largeFromM2 ? grid.largeRate : grid.smallRate;
}

export function surfaceEstimate(input: { services?: string[] | null; surfaceM2?: number | null }) {
  const surface = input.surfaceM2 && input.surfaceM2 > 0 ? Math.round(input.surfaceM2) : null;
  if (!surface) return { value: 0, label: "Surface inconnue : à chiffrer", priced: false };
  const grid = pricingGrid();
  const services = (input.services ?? []).filter(Boolean);
  const lines = (services.length ? services : ["Nettoyage par drone"])
    .map((s) => ({ service: s, rate: rate(s, surface, grid) }))
    .filter((r) => r.rate > 0);
  if (!lines.length) return { value: 0, label: "Tarifs au m² non réglés : à chiffrer", priced: false };
  const raw = lines.reduce((sum, r) => sum + r.rate * surface, 0);
  const value = Math.round(Math.max(raw, grid.minimum));
  return {
    value,
    priced: true,
    label: `${lines.map((r) => `${r.service} : ${surface} m² × ${r.rate} €`).join(" + ")}${value > raw ? ` (minimum ${grid.minimum} €)` : ""}`,
  };
}
