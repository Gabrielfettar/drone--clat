import { test } from "node:test";
import assert from "node:assert/strict";
import { sharedFlag, inboxMessageWhere, inboxAccountWhere } from "./inbox-access";

test("seule une boîte d'équipe peut être partagée", () => {
  assert.equal(sharedFlag("TEAM", true), true);
  assert.equal(sharedFlag("OUTREACH", true), false);
  assert.equal(sharedFlag("TEAM", false), false);
  assert.equal(sharedFlag(undefined, true), false);
});

test("visibilité : ses boîtes + les boîtes d'équipe partagées", () => {
  assert.deepEqual(inboxAccountWhere("u1"), { OR: [{ ownerId: "u1" }, { shared: true, kind: "TEAM" }] });
  assert.deepEqual(inboxMessageWhere("u1"), { OR: [{ ownerId: "u1" }, { account: { shared: true, kind: "TEAM" } }] });
});
