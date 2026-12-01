/**
 * Coût de revient d'un chantier (pur, testé dans cost-model.test.ts).
 * Tous les tarifs viennent des réglages du CRM (Réglages → Coûts de revient) : aucun
 * prix n'est codé en dur. Un tarif non renseigné rend le poste « à renseigner » et le
 * total « incomplet », jamais faux.
 * Quantités de produit : fiches Dalep (voir field-process.ts).
 */
import { DALEP_BLEU, DALEP_VERT } from "@/lib/field-process";

export type HydrofugeMode = "none" | "mix" | "nextDay";

export type CostSettings = {
  vertPricePerL: number | null; // € HT le litre de Dalep 2100 (vert)
  bleuPricePerL: number | null; // € HT le litre de D21 (bleu)
  hydrofuge: HydrofugeMode; // pas d'hydrofuge, mélangé (1+7+1) ou le lendemain (0,2 L/m²)
  costPerKm: number | null; // € par km parcouru (carburant + usure du Kangoo)
  pilotHalfDay: number | null; // € HT la demi-journée du droniste
  pilotFullDay: number | null; // € HT la journée du droniste
  helperHalfDay: number | null; // € HT la demi-journée d'un aide (optionnel)
  helperFullDay: number | null;
  productivityM2PerHour: number | null; // rendement de pulvérisation
  setupMinutes: number | null; // installation + rangement sur place, par passage
  halfDayHours: number; // au-delà : journée
  fullDayHours: number;
  fixedPerJob: number | null; // usure drone, assurance… par chantier (optionnel)
  coefficient: number | null; // charges + marge : prix conseillé = coût × coefficient
  defaultPitchDeg: number; // pente utilisée quand l'IGN n'a pas les hauteurs du toit
};

export const DEFAULT_COST_SETTINGS: CostSettings = {
  vertPricePerL: null,
  bleuPricePerL: null,
  hydrofuge: "nextDay",
  costPerKm: null,
  pilotHalfDay: null,
  pilotFullDay: null,
  helperHalfDay: null,
  helperFullDay: null,
  productivityM2PerHour: null,
  setupMinutes: null,
  halfDayHours: 4,
  fullDayHours: 8,
  fixedPerJob: null,
  coefficient: null,
  defaultPitchDeg: 35,
};

export type Line = { key: string; label: string; detail: string; amount: number | null; missing?: string };

export type CostResult = {
  roofM2: number;
  visits: number;
  hoursPerVisit: (number | null)[];
  dayKinds: ("demi-journée" | "journée" | string | null)[];
  lines: Line[];
  total: number;
  complete: boolean;
  missing: string[];
  suggestedPrice: number | null;
};

const r2 = (n: number) => Math.round(n * 100) / 100;
const fmt = (n: number) => n.toLocaleString("fr-FR", { maximumFractionDigits: 2 });

/** Durée facturée au droniste pour un passage : demi-journée, journée ou plusieurs journées. */
export function dayKind(hours: number, s: Pick<CostSettings, "halfDayHours" | "fullDayHours">) {
  if (hours <= s.halfDayHours) return { kind: "demi-journée", halfDays: 1, fullDays: 0 };
  if (hours <= s.fullDayHours) return { kind: "journée", halfDays: 0, fullDays: 1 };
  const days = Math.ceil(hours / s.fullDayHours);
  return { kind: `${days} journées`, halfDays: 0, fullDays: days };
}

export function computeCost(input: { roofM2: number; routeKm: number | null; routeMin: number | null }, s: CostSettings): CostResult {
  const m2 = Math.max(0, input.roofM2);
  const lines: Line[] = [];
  const missing = new Set<string>();
  const need = (v: number | null, label: string) => { if (v == null) missing.add(label); return v; };

  // Produits
  const vertConcentrate = m2 * DALEP_VERT.mixPerM2 / (1 + DALEP_VERT.waterPerLitre);
  const pv = need(s.vertPricePerL, "Prix du litre de Dalep vert");
  lines.push({ key: "vert", label: "Dalep vert (2100)", detail: `${fmt(r2(vertConcentrate))} L de concentré (1 + 7, 0,5 L de mélange/m²)`, amount: pv == null ? null : r2(vertConcentrate * pv), missing: pv == null ? "Prix du litre" : undefined });
  if (s.hydrofuge !== "none") {
    const bleuL = s.hydrofuge === "mix" ? vertConcentrate : m2 * DALEP_BLEU.litresPerM2;
    const pb = need(s.bleuPricePerL, "Prix du litre de Dalep bleu");
    lines.push({ key: "bleu", label: "Dalep bleu (D21)", detail: `${fmt(r2(bleuL))} L ${s.hydrofuge === "mix" ? "(1 L par litre de vert, même passage)" : "(pur, 0,2 L/m², le lendemain)"}`, amount: pb == null ? null : r2(bleuL * pb), missing: pb == null ? "Prix du litre" : undefined });
  }

  // Temps et passages
  const visits = s.hydrofuge === "nextDay" ? 2 : 1;
  const prod = need(s.productivityM2PerHour, "Rendement (m² par heure)");
  const setup = need(s.setupMinutes, "Temps d'installation et de rangement");
  const travelH = input.routeMin != null ? (2 * input.routeMin) / 60 : null;
  if (travelH == null) missing.add("Temps de trajet (adresse non localisée)");
  const hoursPerVisit: (number | null)[] = [];
  for (let v = 0; v < visits; v++) {
    hoursPerVisit.push(prod && setup != null && travelH != null ? r2(travelH + setup / 60 + m2 / prod) : null);
  }

  // Droniste (et aide éventuel)
  const dayKinds: CostResult["dayKinds"] = [];
  let pilot: number | null = 0;
  let helper: number | null = s.helperHalfDay != null || s.helperFullDay != null ? 0 : null;
  for (const h of hoursPerVisit) {
    if (h == null) { dayKinds.push(null); pilot = null; helper = null; continue; }
    const d = dayKind(h, s);
    dayKinds.push(d.kind);
    const half = need(s.pilotHalfDay, "Tarif droniste à la demi-journée");
    const full = need(s.pilotFullDay, "Tarif droniste à la journée");
    if (pilot != null) pilot = (d.halfDays && half == null) || (d.fullDays && full == null) ? null : pilot + d.halfDays * (half ?? 0) + d.fullDays * (full ?? 0);
    if (helper != null) helper = (d.halfDays && s.helperHalfDay == null) || (d.fullDays && s.helperFullDay == null) ? null : helper + d.halfDays * (s.helperHalfDay ?? 0) + d.fullDays * (s.helperFullDay ?? 0);
  }
  const timeDetail = hoursPerVisit.every((h) => h != null)
    ? hoursPerVisit.map((h, i) => `${visits > 1 ? `passage ${i + 1} : ` : ""}${fmt(h!)} h → ${dayKinds[i]}`).join(" · ")
    : "Temps non calculable";
  lines.push({ key: "pilot", label: "Droniste", detail: timeDetail, amount: pilot == null ? null : r2(pilot), missing: pilot == null ? "Tarifs ou temps à renseigner" : undefined });
  if (s.helperHalfDay != null || s.helperFullDay != null) lines.push({ key: "helper", label: "Aide au sol", detail: timeDetail, amount: helper == null ? null : r2(helper) });

  // Déplacements
  const ckm = need(s.costPerKm, "Coût au km du Kangoo");
  const km = input.routeKm != null ? 2 * input.routeKm * visits : null;
  lines.push({ key: "fuel", label: "Déplacements (Kangoo)", detail: km != null ? `${fmt(r2(km))} km (${visits} aller-retour${visits > 1 ? "s" : ""})` : "Distance inconnue", amount: km != null && ckm != null ? r2(km * ckm) : null, missing: ckm == null ? "Coût au km" : km == null ? "Distance" : undefined });

  if (s.fixedPerJob != null) lines.push({ key: "fixed", label: "Frais fixes par chantier", detail: "Usure du drone, assurance…", amount: s.fixedPerJob });

  const total = r2(lines.reduce((t, l) => t + (l.amount ?? 0), 0));
  const complete = lines.every((l) => l.amount != null);
  const coef = need(s.coefficient, "Coefficient (charges + marge)");
  return {
    roofM2: m2, visits, hoursPerVisit, dayKinds, lines, total, complete,
    missing: [...missing],
    suggestedPrice: complete && coef != null ? Math.round(total * coef) : null,
  };
}

/** Nettoie des réglages venant de la base ou d'un formulaire. */
export function normalizeSettings(raw: Partial<Record<keyof CostSettings, unknown>>): CostSettings {
  const n = (v: unknown, fallback: number | null) => {
    if (v === null || v === undefined || v === "") return fallback;
    const x = typeof v === "number" ? v : Number(String(v).replace(",", "."));
    return Number.isFinite(x) && x >= 0 ? x : fallback;
  };
  const d = DEFAULT_COST_SETTINGS;
  const hydro = raw.hydrofuge === "none" || raw.hydrofuge === "mix" || raw.hydrofuge === "nextDay" ? raw.hydrofuge : d.hydrofuge;
  return {
    vertPricePerL: n(raw.vertPricePerL, null), bleuPricePerL: n(raw.bleuPricePerL, null), hydrofuge: hydro,
    costPerKm: n(raw.costPerKm, null), pilotHalfDay: n(raw.pilotHalfDay, null), pilotFullDay: n(raw.pilotFullDay, null),
    helperHalfDay: n(raw.helperHalfDay, null), helperFullDay: n(raw.helperFullDay, null),
    productivityM2PerHour: n(raw.productivityM2PerHour, null) || null, setupMinutes: n(raw.setupMinutes, null),
    halfDayHours: n(raw.halfDayHours, d.halfDayHours) || d.halfDayHours, fullDayHours: n(raw.fullDayHours, d.fullDayHours) || d.fullDayHours,
    fixedPerJob: n(raw.fixedPerJob, null), coefficient: n(raw.coefficient, null) || null,
    defaultPitchDeg: Math.min(60, n(raw.defaultPitchDeg, d.defaultPitchDeg) ?? d.defaultPitchDeg),
  };
}
