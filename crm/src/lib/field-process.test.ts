import { test } from "node:test";
import assert from "node:assert/strict";
import { ceilHalf, planForSurface, planForTank } from "./field-process";

test("ceilHalf arrondit au demi-litre supérieur", () => {
  assert.equal(ceilHalf(1), 1);
  assert.equal(ceilHalf(1.01), 1.5);
  assert.equal(ceilHalf(1.5), 1.5);
  assert.equal(ceilHalf(1.6), 2);
});

test("80 m² = un bidon de 5 L de Dalep 2100 (fiche Dalep)", () => {
  const p = planForSurface(80)!;
  assert.equal(p.vert.concentrateL, 5);
  assert.equal(p.vert.waterL, 35);
  assert.equal(p.vert.mixL, 40); // 0,5 L par m²
  assert.equal(p.vert.cans5L, 1);
  assert.equal(p.bleu.litres, 16); // 0,2 L par m²
  assert.equal(p.bleu.cans5L, 4);
});

test("120 m² : concentré arrondi au demi-litre supérieur", () => {
  const p = planForSurface(120)!;
  assert.equal(p.vert.concentrateL, 7.5);
  assert.equal(p.vert.waterL, 52.5);
  assert.equal(p.vert.cans5L, 2);
  assert.equal(p.bleu.litres, 24);
});

test("surface invalide → null", () => {
  assert.equal(planForSurface(0), null);
  assert.equal(planForSurface(-5), null);
  assert.equal(planForSurface(Number.NaN), null);
});

test("cuve de 16 L : 2 L de concentré + 14 L d'eau, 32 m²", () => {
  assert.deepEqual(planForTank(16), { concentrateL: 2, waterL: 14, coversM2: 32 });
  assert.equal(planForTank(0), null);
});
