import { test } from "node:test";
import assert from "node:assert/strict";
import { AUTOMATION_RULES, applyToggle, ruleEnabled, describeStepResult } from "./automation-rules";

test("identifiants uniques et étapes du cycle uniques", () => {
  const ids = AUTOMATION_RULES.map((r) => r.id);
  assert.equal(new Set(ids).size, ids.length);
  const steps = AUTOMATION_RULES.filter((r) => r.kind === "scheduled").map((r) => r.step);
  assert.ok(steps.every(Boolean));
  assert.equal(new Set(steps).size, steps.length);
});

test("couper puis rallumer une règle", () => {
  const off = applyToggle([], "quote.sent_followup_task", false);
  assert.deepEqual(off, { ok: true, disabled: ["quote.sent_followup_task"] });
  assert.equal(ruleEnabled(off.ok ? off.disabled : [], "quote.sent_followup_task"), false);
  const on = applyToggle(off.ok ? off.disabled : [], "quote.sent_followup_task", true);
  assert.deepEqual(on, { ok: true, disabled: [] });
});

test("une règle verrouillée ne se coupe pas et reste active", () => {
  const r = applyToggle([], "sched.inbox", false);
  assert.equal(r.ok, false);
  assert.equal(ruleEnabled(["sched.inbox"], "sched.inbox"), true);
});

test("identifiant inconnu refusé, entrées inconnues nettoyées", () => {
  assert.equal(applyToggle([], "nimporte.quoi", false).ok, false);
  assert.deepEqual(applyToggle(["vieux.truc"], "sched.linkedin", false), { ok: true, disabled: ["sched.linkedin"] });
});

test("résumé du résultat d'une étape", () => {
  assert.equal(describeStepResult(undefined).tone, "idle");
  assert.equal(describeStepResult({ disabled: true }).tone, "off");
  assert.equal(describeStepResult({ error: "boom" }).tone, "error");
  assert.match(describeStepResult({ created: 2 }).text, /created : 2/);
});
