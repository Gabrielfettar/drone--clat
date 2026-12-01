/**
 * Estimation de la toiture d'un prospect à partir de son adresse, puis coût de revient.
 *
 * Sources (gratuites, sans clé, services publics de l'IGN — Géoplateforme) :
 * - bâtiments BD TOPO (contour, altitudes min/max du toit, matériau, usage) : WFS data.geopf.fr ;
 * - itinéraire routier depuis la base (distance, durée) : data.geopf.fr/navigation/itineraire.
 * Source optionnelle : Google Solar API (Building Insights) si GOOGLE_SOLAR_API_KEY est
 * défini, pour comparer la surface. Rien n'est envoyé au client : usage interne.
 * Aucun appel n'est bloquant : une source en panne laisse un message, pas une erreur.
 */
import { prisma } from "@/lib/db";
import { BUSINESS } from "@/lib/business";
import { geocodeFr, haversineKm } from "@/lib/geo";
import { readState, writeState } from "@/lib/integration-state";
import { buildingFromFeature, pickMain, roofAreaM2, type IgnFeature, type PitchSource, type RoofBuilding } from "@/lib/roof-geometry";
import { computeCost, DEFAULT_COST_SETTINGS, normalizeSettings, type CostSettings } from "@/lib/cost-model";

const SETTINGS_ID = "cost-settings";
const UA = { "User-Agent": "DroneEclat-CRM/1.0" };

export async function costSettings(): Promise<CostSettings> {
  return normalizeSettings(await readState<Partial<CostSettings>>(SETTINGS_ID, {}));
}

export async function saveCostSettings(raw: Partial<Record<keyof CostSettings, unknown>>) {
  const s = normalizeSettings(raw);
  await writeState(SETTINGS_ID, s);
  return s;
}

export const googleSolarConfigured = () => Boolean(process.env.GOOGLE_SOLAR_API_KEY?.trim());

export type GoogleRoof = { roofM2: number; groundM2: number | null; segments: number; quality: string | null; imageryDate: string | null } | { error: string };

export type RoofEstimateData = {
  status: "ok" | "no_address" | "no_building";
  computedAt: string;
  address: string;
  point: { lat: number; lng: number } | null;
  buildings: RoofBuilding[];
  included: string[]; // bâtiments comptés dans la surface
  pitchOverride: number | null; // pente saisie à la main (°)
  surfaceOverride: number | null; // surface saisie à la main (m²)
  route: { km: number; min: number; source: "ign" | "estimation" } | null;
  google: GoogleRoof | null;
  messages: string[];
};

/* ---------------------------------------------------------------- IGN */

/** France métropolitaine : latitude 41–52, longitude −6–10. Corrige un ordre d'axes inversé. */
function normalizeAxes(f: IgnFeature): IgnFeature {
  if (!f.geometry) return f;
  const first = JSON.stringify(f.geometry.coordinates).match(/-?\d+(\.\d+)?/g);
  if (!first || first.length < 2) return f;
  const a = Number(first[0]), b = Number(first[1]);
  if (!(a > 40 && a < 53 && b > -7 && b < 11)) return f;
  const swap = (c: unknown): unknown => (Array.isArray(c) && typeof c[0] === "number" ? [c[1], c[0], ...c.slice(2)] : Array.isArray(c) ? c.map(swap) : c);
  return { ...f, geometry: { ...f.geometry, coordinates: swap(f.geometry.coordinates) as never } };
}

export async function ignBuildingsAround(point: { lat: number; lng: number }, radiusM = 35): Promise<RoofBuilding[]> {
  const dLat = radiusM / 110_540, dLng = radiusM / (111_320 * Math.cos((point.lat * Math.PI) / 180));
  const url = new URL("https://data.geopf.fr/wfs/ows");
  url.search = new URLSearchParams({
    SERVICE: "WFS", VERSION: "2.0.0", REQUEST: "GetFeature", TYPENAMES: "BDTOPO_V3:batiment",
    OUTPUTFORMAT: "application/json", COUNT: "40",
    BBOX: `${point.lat - dLat},${point.lng - dLng},${point.lat + dLat},${point.lng + dLng},urn:ogc:def:crs:EPSG::4326`,
  }).toString();
  const res = await fetch(url, { headers: UA, signal: AbortSignal.timeout(10_000) });
  if (!res.ok) throw new Error(`IGN bâtiments : HTTP ${res.status}`);
  const data = (await res.json()) as { features?: IgnFeature[] };
  return (data.features ?? [])
    .map((f) => buildingFromFeature(normalizeAxes(f), point))
    .filter((b): b is RoofBuilding => Boolean(b && b.footprintM2 > 3))
    .sort((a, b) => a.distanceM - b.distanceM);
}

export async function ignRoute(to: { lat: number; lng: number }) {
  const url = new URL("https://data.geopf.fr/navigation/itineraire");
  url.search = new URLSearchParams({
    resource: "bdtopo-osrm", profile: "car", optimization: "fastest",
    start: `${BUSINESS.baseLng},${BUSINESS.baseLat}`, end: `${to.lng},${to.lat}`,
    distanceUnit: "kilometer", timeUnit: "minute", getSteps: "false", geometryFormat: "geojson",
  }).toString();
  const res = await fetch(url, { headers: UA, signal: AbortSignal.timeout(10_000) });
  if (!res.ok) throw new Error(`IGN itinéraire : HTTP ${res.status}`);
  const d = (await res.json()) as { distance?: number; duration?: number };
  if (typeof d.distance !== "number" || typeof d.duration !== "number") throw new Error("IGN itinéraire : réponse incomplète");
  return { km: Math.round(d.distance * 10) / 10, min: Math.round(d.duration), source: "ign" as const };
}

/* ------------------------------------------------------------- Google */

export async function googleRoof(point: { lat: number; lng: number }): Promise<GoogleRoof | null> {
  const key = process.env.GOOGLE_SOLAR_API_KEY?.trim();
  if (!key) return null;
  try {
    const url = new URL("https://solar.googleapis.com/v1/buildingInsights:findClosest");
    url.search = new URLSearchParams({
      "location.latitude": String(point.lat), "location.longitude": String(point.lng),
      requiredQuality: "BASE", experiments: "EXPANDED_COVERAGE", key,
    }).toString();
    const res = await fetch(url, { signal: AbortSignal.timeout(10_000) });
    if (res.status === 404) return { error: "Google n'a pas ce bâtiment" };
    if (!res.ok) return { error: `Google Solar : HTTP ${res.status}` };
    type Stats = { areaMeters2?: number; groundAreaMeters2?: number };
    const d = (await res.json()) as { imageryQuality?: string; imageryDate?: { year: number; month: number; day: number }; solarPotential?: { wholeRoofStats?: Stats; buildingStats?: Stats; roofSegmentStats?: unknown[] } };
    const whole = d.solarPotential?.wholeRoofStats, building = d.solarPotential?.buildingStats;
    if (!whole?.areaMeters2) return { error: "Google : surface absente" };
    // Recommandation Google : surface du toit × (emprise du bâtiment ÷ emprise de wholeRoofStats).
    const ratio = building?.groundAreaMeters2 && whole.groundAreaMeters2 ? building.groundAreaMeters2 / whole.groundAreaMeters2 : 1;
    return {
      roofM2: Math.round(whole.areaMeters2 * ratio),
      groundM2: building?.groundAreaMeters2 ? Math.round(building.groundAreaMeters2) : null,
      segments: d.solarPotential?.roofSegmentStats?.length ?? 0,
      quality: d.imageryQuality ?? null,
      imageryDate: d.imageryDate ? `${String(d.imageryDate.day).padStart(2, "0")}/${String(d.imageryDate.month).padStart(2, "0")}/${d.imageryDate.year}` : null,
    };
  } catch (e) {
    return { error: `Google Solar : ${(e as Error).message}` };
  }
}

/* ------------------------------------------------------ Calcul + stockage */

/** Surface retenue et pente de chaque bâtiment compté (pente manuelle > IGN > défaut). */
export function summarize(data: RoofEstimateData, s: CostSettings) {
  const parts = data.buildings.filter((b) => data.included.includes(b.id)).map((b) => {
    const source: PitchSource = data.pitchOverride != null ? "manual" : b.pitchDeg == null ? "default" : b.pitchDeg === 0 ? "flat" : "ign";
    const pitch = data.pitchOverride ?? b.pitchDeg ?? s.defaultPitchDeg;
    return { ...b, pitch, pitchSource: source, roofM2: Math.round(roofAreaM2(b.footprintM2, pitch)) };
  });
  const computed = parts.reduce((t, p) => t + p.roofM2, 0);
  const roofM2 = data.surfaceOverride ?? computed;
  const cost = roofM2 > 0 ? computeCost({ roofM2, routeKm: data.route?.km ?? null, routeMin: data.route?.min ?? null }, s) : null;
  return { parts, computedM2: computed, roofM2, cost };
}

export async function getRoofEstimate(leadId: string) {
  const row = await prisma.roofEstimate.findUnique({ where: { leadId } });
  return row ? (row.data as unknown as RoofEstimateData) : null;
}

async function store(leadId: string, data: RoofEstimateData) {
  const s = await costSettings();
  const roofM2 = summarize(data, s).roofM2 || null;
  const json = JSON.parse(JSON.stringify(data));
  await prisma.roofEstimate.upsert({ where: { leadId }, create: { leadId, data: json, roofM2 }, update: { data: json, roofM2 } });
  return data;
}

/** Calcule (ou recalcule) l'estimation d'un prospect. Garde les choix manuels si `keepChoices`. */
export async function estimateRoof(leadId: string, opts: { keepChoices?: boolean } = {}) {
  const lead = await prisma.lead.findUniqueOrThrow({ where: { id: leadId }, select: { streetAddress: true, postalCode: true, city: true, latitude: true, longitude: true } });
  const previous = opts.keepChoices ? await getRoofEstimate(leadId) : null;
  const address = [lead.streetAddress, lead.postalCode, lead.city].filter(Boolean).join(" ");
  const base: RoofEstimateData = {
    status: "ok", computedAt: new Date().toISOString(), address, point: null, buildings: [], included: [],
    pitchOverride: previous?.pitchOverride ?? null, surfaceOverride: previous?.surfaceOverride ?? null,
    route: null, google: null, messages: [],
  };

  // Le point le plus précis : l'adresse complète géocodée (rue + numéro), sinon les coordonnées connues.
  let point: { lat: number; lng: number } | null = null;
  if (lead.streetAddress) {
    const g = await geocodeFr({ address: lead.streetAddress, postalCode: lead.postalCode, city: lead.city });
    if (g) {
      point = { lat: g.lat, lng: g.lng };
      if (lead.latitude == null) await prisma.lead.update({ where: { id: leadId }, data: { latitude: g.lat, longitude: g.lng, distanceKm: g.distanceKm } });
    }
  }
  if (!point && lead.streetAddress && lead.latitude != null && lead.longitude != null) point = { lat: lead.latitude, lng: lead.longitude };
  if (!point) {
    base.status = "no_address";
    base.messages.push(lead.streetAddress ? "Adresse introuvable dans la Base Adresse Nationale : vérifiez-la sur la fiche." : "Pas d'adresse postale (rue et numéro) sur la fiche : impossible de trouver le toit.");
    return store(leadId, base);
  }
  base.point = point;

  const [buildings, route, google] = await Promise.all([
    ignBuildingsAround(point).catch((e) => { base.messages.push(`Bâtiments IGN indisponibles (${(e as Error).message}). Réessayez avec « Recalculer ».`); return [] as RoofBuilding[]; }),
    ignRoute(point).catch(() => {
      const km = Math.round(haversineKm({ lat: BUSINESS.baseLat, lng: BUSINESS.baseLng }, point!) * 1.3);
      base.messages.push("Itinéraire IGN indisponible : distance estimée (vol d'oiseau × 1,3, 60 km/h).");
      return { km, min: km, source: "estimation" as const };
    }),
    googleRoof(point),
  ]);
  base.buildings = buildings;
  base.route = route;
  base.google = google;

  const main = pickMain(buildings);
  if (!main) {
    base.status = "no_building";
    base.messages.push("Aucun bâtiment trouvé à cette adresse dans la BD TOPO : saisissez la surface à la main.");
    return store(leadId, base);
  }
  const keep = previous?.included.filter((id) => buildings.some((b) => b.id === id)) ?? [];
  base.included = keep.length ? keep : [main.id];
  if (main.distanceM > 15) base.messages.push(`Le bâtiment le plus proche est à ${Math.round(main.distanceM)} m de l'adresse : vérifiez sur la vue aérienne que c'est le bon.`);
  if (main.pitchDeg == null) base.messages.push("L'IGN n'a pas les hauteurs de ce toit : pente par défaut appliquée, à ajuster.");
  return store(leadId, base);
}

/** Choix manuels depuis la fiche : bâtiments comptés, pente, surface. */
export async function updateRoofChoices(leadId: string, patch: { included?: string[]; pitchOverride?: number | null; surfaceOverride?: number | null }) {
  const current = await getRoofEstimate(leadId);
  if (!current) throw new Error("Aucune estimation : lancez d'abord le calcul.");
  const next: RoofEstimateData = {
    ...current,
    included: patch.included ? patch.included.filter((id) => current.buildings.some((b) => b.id === id)) : current.included,
    pitchOverride: patch.pitchOverride !== undefined ? patch.pitchOverride : current.pitchOverride,
    surfaceOverride: patch.surfaceOverride !== undefined ? patch.surfaceOverride : current.surfaceOverride,
  };
  return store(leadId, next);
}

export { DEFAULT_COST_SETTINGS };

/**
 * Étape du cycle automatique (règle « sched.roofEstimates ») : calcule la toiture des
 * prospects qui ont une adresse mais pas encore d'estimation, ou dont l'adresse a changé.
 * Au plus 8 par cycle pour rester léger avec les services de l'IGN.
 */
export async function estimatePendingRoofs(limit = 8) {
  const since = new Date(Date.now() - 120 * 86_400_000);
  const leads = await prisma.lead.findMany({
    where: { streetAddress: { not: null }, createdAt: { gte: since } },
    select: { id: true, streetAddress: true, postalCode: true, city: true, roofEstimate: { select: { data: true } } },
    orderBy: { createdAt: "desc" },
    take: 300,
  });
  const todo = leads.filter((l) => {
    const address = [l.streetAddress, l.postalCode, l.city].filter(Boolean).join(" ");
    const prev = l.roofEstimate?.data as unknown as RoofEstimateData | undefined;
    return !prev || prev.address !== address;
  }).slice(0, limit);
  let done = 0;
  for (const l of todo) {
    try {
      // Adresse nouvelle ou modifiée : on repart de zéro (les anciens choix visaient un autre toit).
      const r = await estimateRoof(l.id);
      done++;
      await recordAutomationSafe(`Toiture estimée${r.status === "ok" ? "" : " (à vérifier)"} pour un prospect`, `/leads/${l.id}`);
    } catch (e) {
      console.error("[roof] estimation failed", l.id, e);
    }
  }
  return { checked: leads.length, estimated: done };
}

async function recordAutomationSafe(summary: string, href: string) {
  const { recordAutomation } = await import("@/lib/automations");
  await recordAutomation("sched.roofEstimates", summary, href);
}

/** Tout ce que la fiche affiche : estimation, surface retenue, coût et prix de la grille au m². */
export async function roofView(leadId: string) {
  const data = await getRoofEstimate(leadId);
  if (!data) return null;
  const settings = await costSettings();
  const summary = summarize(data, settings);
  const lead = await prisma.lead.findUnique({ where: { id: leadId }, select: { services: true, surfaceM2: true } });
  const { surfaceEstimate } = await import("@/lib/deal-value");
  const grid = summary.roofM2 > 0 ? surfaceEstimate({ services: lead?.services, surfaceM2: summary.roofM2 }) : null;
  return { data, summary, grid, coefficient: settings.coefficient, leadSurfaceM2: lead?.surfaceM2 ?? null, googleEnabled: googleSolarConfigured() };
}
export type RoofView = NonNullable<Awaited<ReturnType<typeof roofView>>>;
