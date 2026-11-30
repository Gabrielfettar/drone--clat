import { test } from "node:test";
import assert from "node:assert/strict";
import { computeTotals, euros, isExpired, lineTotalCents, parseEurosToCents, quoteNumber } from "./quote-math";

test("ligne : quantité × prix unitaire, remise de ligne, arrondi au centime", () => {
  assert.equal(lineTotalCents({ quantity: 120, unitPriceCents: 650 }), 78_000);
  assert.equal(lineTotalCents({ quantity: 1, unitPriceCents: 10_000, discountPct: 15 }), 8_500);
  assert.equal(lineTotalCents({ quantity: 3.5, unitPriceCents: 333 }), 1_166); // 1165,5 → 1166
  assert.equal(lineTotalCents({ quantity: 2, unitPriceCents: 1000, discountPct: 250 }), 0, "remise plafonnée à 100 %");
});

test("totaux : remise globale puis TVA", () => {
  const t = computeTotals([{ quantity: 120, unitPriceCents: 650 }, { quantity: 1, unitPriceCents: 9_000 }], 10, 20);
  assert.equal(t.subtotalHtCents, 87_000);
  assert.equal(t.discountCents, 8_700);
  assert.equal(t.totalHtCents, 78_300);
  assert.equal(t.totalVatCents, 15_660);
  assert.equal(t.totalTtcCents, 93_960);
});

test("totaux : TVA à 10 %, à 5,5 % et franchise", () => {
  assert.equal(computeTotals([{ quantity: 1, unitPriceCents: 100_000 }], 0, 10).totalTtcCents, 110_000);
  assert.equal(computeTotals([{ quantity: 1, unitPriceCents: 100_000 }], 0, 5.5).totalVatCents, 5_500);
  const f = computeTotals([{ quantity: 1, unitPriceCents: 100_000 }], 0, 0);
  assert.equal(f.totalVatCents, 0);
  assert.equal(f.totalTtcCents, 100_000);
});

test("formats et saisie", () => {
  assert.equal(euros(123_450), "1 234,50 €");
  assert.equal(parseEurosToCents("12,5"), 1250);
  assert.equal(parseEurosToCents("1 200.99"), 120_099);
  assert.equal(parseEurosToCents("abc"), 0);
  assert.equal(quoteNumber(2026, 7), "DEV-2026-0007");
});

test("validité : acceptée jusqu'à la fin du dernier jour", () => {
  const until = new Date(2026, 11, 31, 0, 0, 0);
  assert.equal(isExpired(until, new Date(2026, 11, 31, 18, 0)), false);
  assert.equal(isExpired(until, new Date(2027, 0, 1, 0, 1)), true);
});
