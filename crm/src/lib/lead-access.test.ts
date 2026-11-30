import { test } from "node:test";
import assert from "node:assert/strict";
import { leadScope, pickLeadUpdate } from "./lead-access";

test("leadScope : un commercial ne voit que ses fiches, les autres rôles voient tout, le terrain rien", () => {
  assert.deepEqual(leadScope("SALES", "u1"), { ownerId: "u1" });
  assert.deepEqual(leadScope("ADMIN", "u1"), {});
  assert.deepEqual(leadScope("VIEW_ONLY", "u1"), {});
  assert.equal(leadScope("FIELD", "u1"), null);
  assert.equal(leadScope(undefined, "u1"), null);
});

test("pickLeadUpdate : seuls les champs de la liste blanche passent", () => {
  const { data, error } = pickLeadUpdate(
    { firstName: "Marie", city: "Compiègne", hashedPassword: "x", id: "autre", createdAt: "2020-01-01", quoteRef: "DE-1" },
    { canAssign: false },
  );
  assert.equal(error, undefined);
  assert.deepEqual(data, { firstName: "Marie", city: "Compiègne" });
});

test("pickLeadUpdate : la réattribution est réservée", () => {
  assert.ok(pickLeadUpdate({ ownerId: "u2" }, { canAssign: false }).error);
  assert.deepEqual(pickLeadUpdate({ ownerId: "u2" }, { canAssign: true }).data, { ownerId: "u2" });
});

test("pickLeadUpdate : valeurs contrôlées", () => {
  assert.ok(pickLeadUpdate({ status: "PIRATE" }, { canAssign: true }).error);
  assert.ok(pickLeadUpdate({ clientType: "XX" }, { canAssign: true }).error);
  assert.ok(pickLeadUpdate({ firstName: "" }, { canAssign: true }).error);
  assert.ok(pickLeadUpdate({ nextFollowUpAt: "pas une date" }, { canAssign: true }).error);
  assert.deepEqual(pickLeadUpdate({ score: 250 }, { canAssign: true }).data, { score: 100 });
  assert.deepEqual(pickLeadUpdate({ email: "", tags: ["a", "b"] }, { canAssign: true }).data, { email: null, tags: ["a", "b"] });
});
