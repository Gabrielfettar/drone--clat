import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { websiteSource, validMetaSignature, leadgenEvents, parseGraphLead } from "./meta-leads";

test("source d'une demande du site", () => {
  assert.equal(websiteSource({ acquisition: "Meta Ads" }), "META_ADS");
  assert.equal(websiteSource({ acquisition: "facebook / paid", utmSource: "facebook" }), "META_ADS");
  assert.equal(websiteSource({ utmSource: "ig" }), "META_ADS");
  assert.equal(websiteSource({ acquisition: "Google Ads" }), "GOOGLE");
  assert.equal(websiteSource({ acquisition: "Recherche (google.fr)" }), "WEBSITE");
  assert.equal(websiteSource({ utmSource: "analytics" }), "WEBSITE");
  assert.equal(websiteSource({}), "WEBSITE");
});

test("signature du webhook Meta", () => {
  const body = '{"object":"page"}';
  const sig = "sha256=" + createHmac("sha256", "s3cret").update(body).digest("hex");
  assert.equal(validMetaSignature(body, sig, "s3cret"), true);
  assert.equal(validMetaSignature(body + " ", sig, "s3cret"), false);
  assert.equal(validMetaSignature(body, sig, "autre"), false);
  assert.equal(validMetaSignature(body, null, "s3cret"), false);
  assert.equal(validMetaSignature(body, sig, undefined), false);
  assert.equal(validMetaSignature(body, "sha256=zz", "s3cret"), false);
});

test("lecture d'une notification leadgen", () => {
  const evs = leadgenEvents({
    object: "page",
    entry: [{ changes: [
      { field: "leadgen", value: { leadgen_id: "123456789012", page_id: "999", form_id: "55", created_time: 1700000000 } },
      { field: "feed", value: { leadgen_id: "1234567" } },
      { field: "leadgen", value: { leadgen_id: "../../me" } },
    ] }],
  });
  assert.deepEqual(evs, [{ leadgenId: "123456789012", pageId: "999", formId: "55", adId: undefined, createdTime: 1700000000 }]);
  assert.deepEqual(leadgenEvents({ object: "user", entry: [] }), []);
  assert.deepEqual(leadgenEvents(null), []);
});

test("champs d'un prospect Meta (standards, français, questions libres)", () => {
  const f = parseGraphLead({
    id: "1",
    platform: "ig",
    campaign_name: "Démoussage printemps",
    ad_name: "Vidéo toit",
    field_data: [
      { name: "full_name", values: ["Marie Dupont"] },
      { name: "email", values: ["Marie@Exemple.fr"] },
      { name: "phone_number", values: ["+33612345678"] },
      { name: "Code postal", values: ["60200"] },
      { name: "Surface de la toiture (m²)", values: ["120 m²"] },
      { name: "quand_souhaitez-vous_l'intervention_?", values: ["Ce printemps"] },
    ],
  });
  assert.equal(f.name, "Marie Dupont");
  assert.equal(f.email, "marie@exemple.fr");
  assert.equal(f.phone, "+33612345678");
  assert.equal(f.postalCode, "60200");
  assert.equal(f.surface, 120);
  assert.equal(f.platform, "Instagram");
  assert.equal(f.campaign, "Démoussage printemps");
  assert.deepEqual(f.answers, ["quand souhaitez-vous l'intervention ? : Ce printemps"]);
  assert.equal(parseGraphLead({ id: "2", field_data: [{ name: "first_name", values: ["Paul"] }, { name: "last_name", values: ["Martin"] }] }).name, "Paul Martin");
});
