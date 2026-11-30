import { test } from "node:test";
import assert from "node:assert/strict";
import { groupLeads, totals, parseInsights, leadStage, pct } from "./meta-report";

const L = (adCampaign: string | null, status: string, quotes: { status: string; totalHtCents: number }[] = [], adName: string | null = null) =>
  ({ adCampaign, adName, adPlatform: "Facebook", status, quotes });

test("étapes d'un prospect", () => {
  assert.deepEqual(leadStage(L("A", "NEW")), { contacted: false, quoted: false, won: false, revenueCents: 0 });
  assert.deepEqual(leadStage(L("A", "NEGOTIATION", [{ status: "SENT", totalHtCents: 90000 }])), { contacted: true, quoted: true, won: false, revenueCents: 0 });
  assert.deepEqual(leadStage(L("A", "WON", [{ status: "CANCELED", totalHtCents: 1 }, { status: "ACCEPTED", totalHtCents: 120000 }])), { contacted: true, quoted: true, won: true, revenueCents: 120000 });
});

test("regroupement par campagne avec dépenses, coût par prospect et retour", () => {
  const leads = [
    L("Printemps", "NEW"),
    L("Printemps", "CONTACTED"),
    L("Printemps", "WON", [{ status: "ACCEPTED", totalHtCents: 150000 }]),
    L(null, "NEW"),
  ];
  const spend = new Map([["Printemps", { spendCents: 30000, impressions: 10000, clicks: 200 }], ["Automne", { spendCents: 5000, impressions: 900, clicks: 10 }]]);
  const rows = groupLeads(leads, "campaign", spend);
  const p = rows.find((r) => r.key === "Printemps")!;
  assert.equal(p.leads, 3);
  assert.equal(p.contacted, 2);
  assert.equal(p.won, 1);
  assert.equal(p.revenueCents, 150000);
  assert.equal(p.costPerLeadCents, 10000);
  assert.equal(p.roas, 5);
  const a = rows.find((r) => r.key === "Automne")!;
  assert.equal(a.leads, 0);
  assert.equal(a.costPerLeadCents, null);
  assert.ok(rows.some((r) => r.key === "Sans campagne identifiée"));
  const t = totals(rows);
  assert.equal(t.leads, 4);
  assert.equal(t.spend?.spendCents, 35000);
  assert.equal(t.costPerLeadCents, 8750);
});

test("lecture des dépenses Meta", () => {
  const m = parseInsights({ data: [{ campaign_name: "Printemps", spend: "12.34", impressions: "1000", clicks: "20" }, { campaign_name: "Printemps", spend: "1", impressions: "10", clicks: "1" }, { spend: "5" }] });
  assert.deepEqual(m.get("Printemps"), { spendCents: 1334, impressions: 1010, clicks: 21 });
  assert.equal(m.size, 1);
  assert.equal(parseInsights(null).size, 0);
});

test("pourcentage", () => {
  assert.equal(pct(1, 3), 33);
  assert.equal(pct(1, 0), null);
});
