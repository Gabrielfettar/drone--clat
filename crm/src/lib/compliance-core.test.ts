import { test } from "node:test";
import assert from "node:assert/strict";
import { DOC_KINDS, findKind, requiredKinds } from "./compliance-catalog";
import { coverage, docState, interventionReadiness, nextAlertStage, suggestedExpiry, supersededBy, type DocLike } from "./compliance-core";
import { spaceFor, homeFor, allowedPath } from "./spaces";

const now = new Date("2026-12-05T12:00:00Z");
const days = (n: number) => new Date(now.getTime() + n * 86_400_000);
let n = 0;
const doc = (kind: string, over: Partial<DocLike> = {}): DocLike => ({ id: `d${++n}`, kind, status: "VALID", expiresAt: null, ...over });

test("catalogue : identifiants uniques, jamais « certifié DGAC »", () => {
  const ids = DOC_KINDS.map((k) => k.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const k of DOC_KINDS) {
    assert.ok(k.id.split(".")[0], k.id);
    assert.ok(!/certifi[ée]\s+DGAC/i.test(`${k.label} ${k.hint ?? ""}`), k.id);
  }
  assert.ok(findKind("company.rc_pro")?.blocking);
});

test("pièces prestataire en plus pour un prestataire externe", () => {
  const employee = requiredKinds("PERSON", { isContractor: false }).map((k) => k.id);
  const contractor = requiredKinds("PERSON", { isContractor: true }).map((k) => k.id);
  assert.ok(!employee.includes("person.urssaf"));
  assert.ok(contractor.includes("person.urssaf"));
  assert.ok(contractor.length > employee.length);
});

test("état d'un document selon l'échéance et la vérification", () => {
  assert.equal(docState(doc("x", { expiresAt: days(90) }), now), "valid");
  assert.equal(docState(doc("x", { expiresAt: days(10) }), now), "expiring");
  assert.equal(docState(doc("x", { expiresAt: days(-1) }), now), "expired");
  assert.equal(docState(doc("x", { status: "PENDING", expiresAt: days(90) }), now), "pending");
  assert.equal(docState(doc("x", { status: "PENDING", expiresAt: days(-3) }), now), "expired");
  assert.equal(docState(doc("x", { status: "REJECTED" }), now), "rejected");
  assert.equal(docState(doc("x"), now), "valid", "sans échéance : valable");
});

test("couverture : garde le meilleur document et liste les manques", () => {
  const docs = [
    doc("company.rc_pro", { expiresAt: days(-20) }),
    doc("company.rc_pro", { expiresAt: days(200) }),
    doc("company.urssaf", { expiresAt: days(5) }),
    doc("company.other"),
  ];
  const c = coverage("COMPANY", docs, { at: now });
  const row = (id: string) => c.rows.find((r) => r.kind.id === id)!;
  assert.equal(row("company.rc_pro").state, "valid");
  assert.equal(row("company.urssaf").state, "expiring");
  assert.equal(row("company.kbis").state, "missing");
  assert.equal(c.extra.length, 1);
  assert.ok(c.percent > 0 && c.percent < 100);
});

test("chantier bloqué si l'assurance expire avant la date du vol", () => {
  const company = requiredKinds("COMPANY").map((k) => doc(k.id, { expiresAt: k.id === "company.rc_pro" ? days(10) : days(400) }));
  const pilot = { name: "Lucas", isContractor: false, docs: requiredKinds("PERSON").map((k) => doc(k.id)) };
  const drone = { name: "Drone 1", status: "ACTIVE", docs: requiredKinds("DRONE").map((k) => doc(k.id, { expiresAt: days(300) })) };
  assert.equal(interventionReadiness({ at: days(5), company, pilot, drone }).ready, true);
  const later = interventionReadiness({ at: days(30), company, pilot, drone });
  assert.equal(later.ready, false);
  assert.ok(later.issues[0].label.includes("responsabilité civile professionnelle"));
});

test("chantier : pilote manquant bloque, drone manquant avertit", () => {
  const company = requiredKinds("COMPANY").map((k) => doc(k.id));
  const r = interventionReadiness({ at: now, company, pilot: null, drone: null });
  assert.equal(r.ready, false);
  assert.ok(r.issues.some((i) => i.level === "warn" && i.who === "Drone"));
  const grounded = interventionReadiness({ at: now, company, pilot: { name: "A", isContractor: false, docs: requiredKinds("PERSON").map((k) => doc(k.id)) }, drone: { name: "D", status: "MAINTENANCE", docs: requiredKinds("DRONE").map((k) => doc(k.id)) } });
  assert.equal(grounded.ready, false);
});

test("alertes d'échéance envoyées une fois par niveau", () => {
  assert.equal(nextAlertStage(doc("x", { expiresAt: days(100) }), now), null);
  assert.equal(nextAlertStage(doc("x", { expiresAt: days(20) }), now), 1);
  assert.equal(nextAlertStage(doc("x", { expiresAt: days(20), alertStage: 1 }), now), null);
  assert.equal(nextAlertStage(doc("x", { expiresAt: days(-1), alertStage: 1 }), now), 2);
  assert.equal(nextAlertStage(doc("x", { expiresAt: days(-1), status: "PENDING" }), now), null);
});

test("échéance proposée et documents remplacés", () => {
  assert.equal(suggestedExpiry("company.urssaf", new Date("2026-01-15"))?.toISOString().slice(0, 10), "2026-07-15");
  assert.equal(suggestedExpiry("company.cgv", new Date("2026-01-15")), null);
  const a = { ...doc("company.rc_pro", { expiresAt: days(10) }), createdAt: days(-300) };
  const b = { ...doc("company.rc_pro", { expiresAt: days(375) }), createdAt: days(0) };
  assert.deepEqual(supersededBy([a, b]), [a.id]);
});

test("espaces par rôle : chacun reste chez soi", () => {
  assert.equal(homeFor("CLIENT"), "/espace-client");
  assert.equal(homeFor("FIELD"), "/mes-chantiers");
  assert.equal(homeFor("SECRETARY"), "/secretariat");
  assert.equal(homeFor("ADMIN"), "/dashboard");
  assert.equal(spaceFor("SALES"), "commercial");
  assert.equal(allowedPath("CLIENT", "/espace-client/documents"), true);
  assert.equal(allowedPath("CLIENT", "/leads"), false);
  assert.equal(allowedPath("CLIENT", "/api/documents/abc/file"), true);
  assert.equal(allowedPath("FIELD", "/mes-documents"), true);
  assert.equal(allowedPath("FIELD", "/espace-client"), false);
  assert.equal(allowedPath("ADMIN", "/espace-client"), true);
  assert.equal(allowedPath("ADMIN", "/leads"), true);
});
