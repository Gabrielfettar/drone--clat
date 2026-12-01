/**
 * Géométrie des toitures (pur, testé dans roof-geometry.test.ts).
 * Les contours viennent de la BD TOPO de l'IGN (longitude, latitude en degrés).
 * Surface du toit = emprise au sol ÷ cos(pente). La pente est déduite de l'écart entre
 * l'altitude maximale et minimale du toit (IGN) sur la demi-largeur du bâtiment :
 * c'est une estimation, toujours modifiable dans le CRM.
 */

export type LngLat = [number, number];
type XY = [number, number];

const M_PER_DEG_LAT = 110_540;
const mPerDegLng = (lat: number) => 111_320 * Math.cos((lat * Math.PI) / 180);

/** Projette un anneau en mètres autour d'une origine (précis à l'échelle d'une maison). */
export function toLocal(ring: LngLat[], origin: { lat: number; lng: number }): XY[] {
  const kx = mPerDegLng(origin.lat);
  return ring.map(([lng, lat]) => [(lng - origin.lng) * kx, (lat - origin.lat) * M_PER_DEG_LAT]);
}

/** Aire (m²) d'un polygone en mètres (formule du lacet). */
export function polygonAreaXY(pts: XY[]) {
  let s = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x1, y1] = pts[i];
    const [x2, y2] = pts[(i + 1) % pts.length];
    s += x1 * y2 - x2 * y1;
  }
  return Math.abs(s) / 2;
}

/** Aire au sol (m²) d'un polygone GeoJSON : anneau extérieur moins les trous. */
export function footprintAreaM2(rings: LngLat[][], origin: { lat: number; lng: number }) {
  if (!rings.length) return 0;
  const [outer, ...holes] = rings.map((r) => polygonAreaXY(toLocal(r, origin)));
  return Math.max(0, outer - holes.reduce((a, b) => a + b, 0));
}

function convexHull(pts: XY[]): XY[] {
  const p = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (p.length < 3) return p;
  const cross = (o: XY, a: XY, b: XY) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower: XY[] = [];
  for (const q of p) { while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], q) <= 0) lower.pop(); lower.push(q); }
  const upper: XY[] = [];
  for (const q of [...p].reverse()) { while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], q) <= 0) upper.pop(); upper.push(q); }
  return [...lower.slice(0, -1), ...upper.slice(0, -1)];
}

/** Rectangle englobant d'aire minimale : largeur (petit côté) et longueur, en mètres. */
export function orientedBox(pts: XY[]): { width: number; length: number; angle: number; cx: number; cy: number } {
  const hull = convexHull(pts);
  if (hull.length < 3) return { width: 0, length: 0, angle: 0, cx: 0, cy: 0 };
  let best = { area: Infinity, width: 0, length: 0, angle: 0, cx: 0, cy: 0 };
  for (let i = 0; i < hull.length; i++) {
    const [x1, y1] = hull[i];
    const [x2, y2] = hull[(i + 1) % hull.length];
    const len = Math.hypot(x2 - x1, y2 - y1);
    if (len === 0) continue;
    const ux = (x2 - x1) / len, uy = (y2 - y1) / len;
    let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity;
    for (const [x, y] of hull) {
      const u = x * ux + y * uy, v = -x * uy + y * ux;
      minU = Math.min(minU, u); maxU = Math.max(maxU, u); minV = Math.min(minV, v); maxV = Math.max(maxV, v);
    }
    const a = maxU - minU, b = maxV - minV;
    if (a * b < best.area) {
      const mu = (minU + maxU) / 2, mv = (minV + maxV) / 2;
      // angle = direction du grand côté (le faîtage), en radians depuis l'axe est.
      const angle = a >= b ? Math.atan2(uy, ux) : Math.atan2(ux, -uy);
      best = { area: a * b, width: Math.min(a, b), length: Math.max(a, b), angle, cx: mu * ux - mv * uy, cy: mu * uy + mv * ux };
    }
  }
  return { width: best.width, length: best.length, angle: best.angle, cx: best.cx, cy: best.cy };
}

export type PitchSource = "ign" | "flat" | "default" | "manual";

/**
 * Pente estimée (degrés) à partir de l'écart d'altitude du toit et de la largeur.
 * Sous 0,5 m d'écart ou sous 5° : toit plat / terrasse (0°). Plafonnée à 60°.
 * Sans altitudes : null (le CRM prend alors la pente par défaut).
 */
export function estimatePitchDeg(roofMin: number | null | undefined, roofMax: number | null | undefined, widthM: number) {
  if (roofMin == null || roofMax == null || !(widthM > 0)) return null;
  const dh = roofMax - roofMin;
  if (!Number.isFinite(dh) || dh < 0) return null;
  if (dh < 0.5) return 0;
  const deg = (Math.atan(dh / (widthM / 2)) * 180) / Math.PI;
  if (deg < 5) return 0;
  return Math.min(60, Math.round(deg));
}

/** Surface du toit (m², dans le plan du toit) à partir de l'emprise et de la pente. */
export function roofAreaM2(footprintM2: number, pitchDeg: number) {
  const p = Math.min(Math.max(pitchDeg, 0), 75);
  return footprintM2 / Math.cos((p * Math.PI) / 180);
}

/** Distance (m) d'un point à un anneau ; 0 si le point est à l'intérieur. */
export function distanceToRingM(ring: LngLat[], point: { lat: number; lng: number }) {
  const pts = toLocal(ring, point); // le point est l'origine (0,0)
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i], [xj, yj] = pts[j];
    if ((yi > 0) !== (yj > 0) && 0 < ((xj - xi) * (0 - yi)) / (yj - yi) + xi) inside = !inside;
  }
  if (inside) return 0;
  let d = Infinity;
  for (let i = 0; i < pts.length; i++) {
    const [x1, y1] = pts[i], [x2, y2] = pts[(i + 1) % pts.length];
    const dx = x2 - x1, dy = y2 - y1, l2 = dx * dx + dy * dy;
    const t = l2 ? Math.max(0, Math.min(1, -(x1 * dx + y1 * dy) / l2)) : 0;
    d = Math.min(d, Math.hypot(x1 + t * dx, y1 + t * dy));
  }
  return d;
}

/** Bâtiment tel que le CRM le garde (contour simplifié pour l'affichage). */
export type RoofBuilding = {
  id: string;
  footprintM2: number;
  widthM: number;
  lengthM: number;
  pitchDeg: number | null; // estimée IGN (null = inconnue)
  roofMaterial: string | null;
  usage: string | null;
  heightM: number | null;
  lightweight: boolean; // construction légère (abri, véranda…)
  distanceM: number; // distance au point de l'adresse
  ring: LngLat[];
};

export type IgnFeature = {
  id?: string;
  geometry: { type: "Polygon" | "MultiPolygon"; coordinates: number[][][] | number[][][][] } | null;
  properties: Record<string, unknown>;
};

const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);

/** Transforme un bâtiment GeoJSON de la BD TOPO en RoofBuilding. */
export function buildingFromFeature(f: IgnFeature, point: { lat: number; lng: number }): RoofBuilding | null {
  if (!f.geometry) return null;
  const polys = (f.geometry.type === "Polygon" ? [f.geometry.coordinates] : f.geometry.coordinates) as number[][][][];
  const rings = polys.flatMap((poly) => poly.map((r) => r.map(([lng, lat]) => [lng, lat] as LngLat)));
  const outer = polys.map((poly) => poly[0].map(([lng, lat]) => [lng, lat] as LngLat));
  if (!outer.length) return null;
  const area = polys.reduce((s, poly) => s + footprintAreaM2(poly.map((r) => r.map(([lng, lat]) => [lng, lat] as LngLat)), point), 0);
  const box = orientedBox(outer.flatMap((r) => toLocal(r, point)));
  const p = f.properties;
  return {
    id: String(p.cleabs ?? f.id ?? Math.random()),
    footprintM2: Math.round(area * 10) / 10,
    widthM: Math.round(box.width * 10) / 10,
    lengthM: Math.round(box.length * 10) / 10,
    pitchDeg: estimatePitchDeg(num(p.altitude_minimale_toit), num(p.altitude_maximale_toit), box.width),
    roofMaterial: str(p.materiaux_de_la_toiture),
    usage: str(p.usage_1),
    heightM: num(p.hauteur),
    lightweight: p.construction_legere === true,
    distanceM: Math.round(Math.min(...outer.map((r) => distanceToRingM(r, point))) * 10) / 10,
    ring: rings.length ? outer.sort((a, b) => b.length - a.length)[0] : [],
  };
}

/** Bâtiment principal : celui qui contient l'adresse, sinon le plus proche. */
export function pickMain(buildings: RoofBuilding[]) {
  return [...buildings].sort((a, b) => a.distanceM - b.distanceM || b.footprintM2 - a.footprintM2)[0] ?? null;
}
