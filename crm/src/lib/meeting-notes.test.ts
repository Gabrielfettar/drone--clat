import { test } from "node:test";
import assert from "node:assert/strict";
import { extractFacts, insightsFromNotes, parseMeetingNotes, wisprShareLink } from "./meeting-notes-core";

const WISPR = `Le client veut faire démousser sa toiture de 140 m² avant le printemps ; devis à envoyer cette semaine.

### Besoins du client
- Toiture en tuile béton très moussue, côté nord
    - gouttières à vérifier
- Budget autour de 2 500 €

### Freins
- A eu un devis moins cher d'un couvreur

### Prochaines étapes
- Envoyer le devis avant vendredi
- [ ] Rappeler le client lundi
`;

test("Wispr Flow : résumé, sections, sous-puces rattachées", () => {
  const p = parseMeetingNotes(WISPR);
  assert.match(p.summary, /démousser sa toiture/);
  assert.equal(p.sections.length, 3);
  assert.deepEqual(p.sections[0].items, ["Toiture en tuile béton très moussue, côté nord (gouttières à vérifier)", "Budget autour de 2 500 €"]);
});

test("données structurées sans IA", () => {
  const i = insightsFromNotes(WISPR);
  assert.equal(i.source, "LECTURE");
  assert.deepEqual(i.nextSteps, ["Envoyer le devis avant vendredi", "Rappeler le client lundi"]);
  assert.equal(i.needs.length, 2);
  assert.deepEqual(i.objections, ["A eu un devis moins cher d'un couvreur"]);
  assert.equal(i.budget, "Budget autour de 2 500 €");
  assert.equal(i.facts.surfaceM2, 140);
  assert.deepEqual(i.facts.amountsEuros, [2500]);
});

test("chiffres : surfaces, montants, e-mails, téléphones", () => {
  const f = extractFacts("Façade de 1 200 m2, toiture 80 m². Prix 3.500 euros. Joindre j.dupont@mail.fr au 06 12 34 56 78.");
  assert.equal(f.surfaceM2, 1200);
  assert.deepEqual(f.amountsEuros, [3500]);
  assert.deepEqual(f.emails, ["j.dupont@mail.fr"]);
  assert.deepEqual(f.phones, ["0612345678"]);
});

test("notes sans titres : puces rangées dans « Notes »", () => {
  const p = parseMeetingNotes("- point un\n- point deux");
  assert.equal(p.summary, "");
  assert.deepEqual(p.sections, [{ title: "Notes", items: ["point un", "point deux"] }]);
});

test("lien de partage Wispr Flow", () => {
  assert.equal(wisprShareLink("https://notes.wisprflow.ai/shared/T2tSBtVq-ab_c"), "https://notes.wisprflow.ai/shared/T2tSBtVq-ab_c");
  assert.equal(wisprShareLink("https://evil.example/shared/x"), null);
  assert.equal(wisprShareLink(""), null);
});
