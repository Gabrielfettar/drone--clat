import { test } from "node:test";
import assert from "node:assert/strict";
import { requestPlan, requestKind, frenchDay } from "./site-requests";

const now = new Date("2026-12-03T14:00:00Z");

test("type de demande", () => {
  assert.equal(requestKind("brochure"), "brochure");
  assert.equal(requestKind("n'importe quoi"), "devis");
  assert.equal(requestKind(undefined), "devis");
  assert.equal(requestPlan({}, now), null);
});

test("rappel : tâche urgente à l'heure promise", () => {
  const p = requestPlan({ kind: "rappel", city: "Compiègne" }, now)!;
  assert.equal(p.task.priority, "URGENT");
  assert.equal(p.task.dueAt.getTime(), now.getTime() + 15 * 60_000);
  assert.match(p.task.title("Marie Dupont"), /Rappeler sous 15 min — Marie Dupont \(Compiègne\)/);
  const later = requestPlan({ kind: "rappel", callbackBy: "2026-12-04T07:15:00Z" }, now)!;
  assert.equal(later.task.dueAt.toISOString(), "2026-12-04T07:15:00.000Z");
  assert.match(later.intro, /vendredi|jeudi/);
});

test("rendez-vous et brochure", () => {
  const r = requestPlan({ kind: "rdv", apptType: "Visite sur place", apptDate: "2026-12-09", apptSlot: "Matin" }, now)!;
  assert.match(r.intro, /Visite sur place le mercredi 9 décembre \(Matin\)/);
  assert.equal(r.tag, "rdv-site");
  const b = requestPlan({ kind: "brochure", brochureSent: "oui", brochureFrom: "contact@drone-eclat.fr" }, now)!;
  assert.match(b.intro, /envoyée automatiquement par e-mail depuis contact@drone-eclat.fr/);
  assert.equal(b.task.priority, "MEDIUM");
  const nb = requestPlan({ kind: "brochure", brochureSent: "non", brochureError: "Aucune boîte mail connectée au CRM" }, now)!;
  assert.match(nb.task.title("Marie"), /Envoyer la brochure/);
  assert.equal(nb.task.priority, "HIGH");
  assert.equal(frenchDay("2026-13-45"), null);
});
