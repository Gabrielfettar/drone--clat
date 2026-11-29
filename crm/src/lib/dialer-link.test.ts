import { test } from "node:test";
import assert from "node:assert/strict";
import { mapCompletedOutcome, signBody, verifySignature } from "./dialer-link";

const SECRET = "test-secret";

test("signature accepte une requête fraîche et bien signée", () => {
  const ts = String(Date.now());
  const body = JSON.stringify({ type: "call.completed" });
  assert.equal(verifySignature(SECRET, ts, body, signBody(SECRET, ts, body)), true);
});

test("signature refuse un corps modifié, un mauvais secret ou un horodatage ancien", () => {
  const ts = String(Date.now());
  const body = '{"a":1}';
  const sig = signBody(SECRET, ts, body);
  assert.equal(verifySignature(SECRET, ts, '{"a":2}', sig), false);
  assert.equal(verifySignature("autre", ts, body, sig), false);
  const old = String(Date.now() - 10 * 60 * 1000);
  assert.equal(verifySignature(SECRET, old, body, signBody(SECRET, old, body)), false);
  assert.equal(verifySignature(SECRET, null, body, sig), false);
  assert.equal(verifySignature("", ts, body, sig), false);
});

test("issues du dialer vers issues du CRM", () => {
  assert.equal(mapCompletedOutcome("connecte"), "CONNECTED");
  assert.equal(mapCompletedOutcome("pas_de_reponse"), "NO_ANSWER");
  assert.equal(mapCompletedOutcome("occupe"), "BUSY");
  assert.equal(mapCompletedOutcome("connecte", "machine"), "VOICEMAIL");
});
