import { test } from "node:test";
import assert from "node:assert/strict";
import { buildingFromFeature, estimatePitchDeg, footprintAreaM2, orientedBox, pickMain, roofAreaM2, toLocal, distanceToRingM, type LngLat } from "./roof-geometry";
import { computeCost, dayKind, DEFAULT_COST_SETTINGS, normalizeSettings, type CostSettings } from "./cost-model";

// Rectangle de 10 m (est-ouest) × 8 m (nord-sud) à Compiègne.
const O = { lat: 49.4179, lng: 2.8261 };
const dLng = 10 / (111_320 * Math.cos((O.lat * Math.PI) / 180));
const dLat = 8 / 110_540;
const rect: LngLat[] = [[O.lng, O.lat], [O.lng + dLng, O.lat], [O.lng + dLng, O.lat + dLat], [O.lng, O.lat + dLat], [O.lng, O.lat]];

test("aire au sol d'un rectangle 10 × 8 m ≈ 80 m²", () => {
  assert.ok(Math.abs(footprintAreaM2([rect], O) - 80) < 0.5);
});

test("rectangle orienté : largeur 8 m, longueur 10 m, même tourné", () => {
  const b = orientedBox(toLocal(rect, O));
  assert.ok(Math.abs(b.width - 8) < 0.05 && Math.abs(b.length - 10) < 0.05);
  const rot = toLocal(rect, O).map(([x, y]) => [x * Math.cos(0.6) - y * Math.sin(0.6), x * Math.sin(0.6) + y * Math.cos(0.6)] as [number, number]);
  const b2 = orientedBox(rot);
  assert.ok(Math.abs(b2.width - 8) < 0.05 && Math.abs(b2.length - 10) < 0.05);
});

test("pente : 4 m de faîtage sur 8 m de large = 45°, toit plat, inconnue", () => {
  assert.equal(estimatePitchDeg(60, 64, 8), 45);
  assert.equal(estimatePitchDeg(60, 60.2, 8), 0);
  assert.equal(estimatePitchDeg(null, 64, 8), null);
  assert.equal(estimatePitchDeg(60, 90, 4), 60); // plafonnée
});

test("surface du toit = emprise ÷ cos(pente)", () => {
  assert.equal(Math.round(roofAreaM2(80, 0)), 80);
  assert.equal(Math.round(roofAreaM2(80, 45)), 113);
  assert.equal(Math.round(roofAreaM2(100, 35)), 122);
});

test("distance : 0 à l'intérieur, ≈ 5 m à 5 m du bord", () => {
  assert.equal(distanceToRingM(rect, { lat: O.lat + dLat / 2, lng: O.lng + dLng / 2 }), 0);
  const outside = { lat: O.lat + dLat / 2, lng: O.lng - 5 / (111_320 * Math.cos((O.lat * Math.PI) / 180)) };
  assert.ok(Math.abs(distanceToRingM(rect, outside) - 5) < 0.1);
});

test("bâtiment IGN → RoofBuilding, et choix du bâtiment principal", () => {
  const center = { lat: O.lat + dLat / 2, lng: O.lng + dLng / 2 };
  const house = buildingFromFeature({ geometry: { type: "MultiPolygon", coordinates: [[rect]] }, properties: { cleabs: "BAT1", altitude_minimale_toit: 60, altitude_maximale_toit: 64, usage_1: "Résidentiel" } }, center)!;
  assert.equal(house.id, "BAT1");
  assert.ok(Math.abs(house.footprintM2 - 80) < 0.5);
  assert.equal(house.pitchDeg, 45);
  assert.equal(house.distanceM, 0);
  const far = { ...house, id: "BAT2", distanceM: 12 };
  assert.equal(pickMain([far, house])!.id, "BAT1");
});

const full: CostSettings = {
  ...DEFAULT_COST_SETTINGS,
  vertPricePerL: 10, bleuPricePerL: 5, hydrofuge: "nextDay", costPerKm: 0.5,
  pilotHalfDay: 150, pilotFullDay: 250, productivityM2PerHour: 100, setupMinutes: 60, coefficient: 2,
};

test("demi-journée, journée, plusieurs journées", () => {
  assert.equal(dayKind(3.5, full).kind, "demi-journée");
  assert.equal(dayKind(6, full).kind, "journée");
  assert.equal(dayKind(12, full).kind, "2 journées");
});

test("coût complet : 160 m², 20 km / 25 min, hydrofuge le lendemain", () => {
  const c = computeCost({ roofM2: 160, routeKm: 20, routeMin: 25 }, full);
  const by = Object.fromEntries(c.lines.map((l) => [l.key, l.amount]));
  assert.equal(by.vert, 100); // 160 × 0,5 / 8 = 10 L × 10 €
  assert.equal(by.bleu, 160); // 160 × 0,2 = 32 L × 5 €
  assert.equal(c.visits, 2);
  assert.deepEqual(c.hoursPerVisit, [3.43, 3.43]); // 50 min de route + 1 h + 1,6 h
  assert.equal(by.pilot, 300); // 2 demi-journées
  assert.equal(by.fuel, 40); // 80 km × 0,5 €
  assert.equal(c.total, 600);
  assert.equal(c.complete, true);
  assert.equal(c.suggestedPrice, 1200);
});

test("tarifs non renseignés : postes « à renseigner », pas de prix conseillé", () => {
  const c = computeCost({ roofM2: 100, routeKm: 10, routeMin: 15 }, DEFAULT_COST_SETTINGS);
  assert.equal(c.complete, false);
  assert.equal(c.suggestedPrice, null);
  assert.ok(c.missing.includes("Prix du litre de Dalep vert"));
  assert.ok(c.missing.includes("Coefficient (charges + marge)"));
});

test("mélange en un passage : 1 visite, autant de bleu que de vert", () => {
  const c = computeCost({ roofM2: 80, routeKm: 10, routeMin: 15 }, { ...full, hydrofuge: "mix" });
  assert.equal(c.visits, 1);
  assert.equal(c.lines.find((l) => l.key === "bleu")!.amount, 25); // 5 L × 5 €
});

test("réglages du formulaire nettoyés", () => {
  const s = normalizeSettings({ vertPricePerL: "12,5", costPerKm: "", hydrofuge: "bad", coefficient: "0", defaultPitchDeg: "80" });
  assert.equal(s.vertPricePerL, 12.5);
  assert.equal(s.costPerKm, null);
  assert.equal(s.hydrofuge, "nextDay");
  assert.equal(s.coefficient, null);
  assert.equal(s.defaultPitchDeg, 60);
});

test("rectangle orienté : centre et direction du faîtage", () => {
  const b = orientedBox(toLocal(rect, O));
  assert.ok(Math.abs(b.cx - 5) < 0.05 && Math.abs(b.cy - 4) < 0.05);
  assert.ok(Math.abs(Math.abs(Math.cos(b.angle)) - 1) < 1e-6); // faîtage est-ouest (grand côté de 10 m)
});
