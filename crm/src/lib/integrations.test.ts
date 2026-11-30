import test from "node:test";
import assert from "node:assert/strict";
import { normalizeCompany } from "./utils";
import { parseTranscript } from "./transcript";

test("company names are compared without legal forms, accents or punctuation", () => {
  assert.equal(normalizeCompany("ACME S.A.S."), normalizeCompany("Acme"));
  assert.equal(normalizeCompany("Société Générale de Nettoyage SARL"), normalizeCompany("generale de nettoyage"));
  assert.equal(normalizeCompany("Boulangerie Côté Pain"), "boulangerie cote pain");
  assert.notEqual(normalizeCompany("Acme Lyon"), normalizeCompany("Acme Paris"));
});

test("full transcripts are split into speaker turns", () => {
  const turns = parseTranscript("[11:22:58] Gabriel Fettar: Allô, bonjour.\n[11:23:04] Caroline Mounier: Oui ?\nsuite de la phrase\n\n[11:26:52] Gabriel Fettar: Au revoir.");
  assert.equal(turns.length, 3);
  assert.deepEqual(turns[1], { time: "11:23:04", speaker: "Caroline Mounier", text: "Oui ?\nsuite de la phrase" });
  assert.deepEqual(parseTranscript("Texte sans horodatage"), [{ time: null, speaker: null, text: "Texte sans horodatage" }]);
  assert.deepEqual(parseTranscript(null), []);
});

test("LinkedIn profile match requires the name and a company word", async () => {
  const { profileMatch } = await import("./linkedin");
  const lead = { firstName: "Marie-Noëlle", lastName: "Mathieu" };
  const good = { link: "https://www.linkedin.com/in/marie-mathieu-123", title: "Marie-Noëlle Mathieu - Directrice - Association La Providence", snippet: "Association La Providence, Nancy" };
  const homonym = { link: "https://www.linkedin.com/in/marie-mathieu-999", title: "Marie-Noëlle Mathieu - Vétérinaire", snippet: "Clinique de Metz" };
  const other = { link: "https://www.linkedin.com/in/jean-dupont", title: "Jean Dupont", snippet: "Association La Providence" };
  const notProfile = { link: "https://www.linkedin.com/company/laprovidence", title: "Association La Providence", snippet: "" };
  assert.ok(profileMatch(good, lead, "Association La Providence"));
  assert.ok(!profileMatch(homonym, lead, "Association La Providence"), "same name, other company rejected");
  assert.ok(!profileMatch(other, lead, "Association La Providence"), "other person rejected");
  assert.ok(!profileMatch(notProfile, lead, "Association La Providence"), "company page is not a profile");
});

test("guidance: empty → nothing, text → priority block at the end of the prompt, capped", async () => {
  const { guidanceBlock, GUIDANCE_MAX } = await import("./guidance");
  assert.equal(guidanceBlock(""), "");
  assert.equal(guidanceBlock("   "), "");
  assert.equal(guidanceBlock(undefined), "");
  const b = guidanceBlock("Proposer jeudi");
  assert.ok(b.includes("CONSIGNES DE L'UTILISATEUR") && b.includes("PRIMENT") && b.trimEnd().endsWith("Proposer jeudi"));
  assert.ok(guidanceBlock("x".repeat(5000)).length < GUIDANCE_MAX + 600);
});

test("contact fields: LinkedIn / website / SIREN-SIRET-Pappers normalization", async () => {
  const { normalizeLinkedIn, normalizeWebsite, parseCompanyId } = await import("./contact-fields");
  assert.equal(normalizeLinkedIn("linkedin.com/in/jean-dupont/"), "https://www.linkedin.com/in/jean-dupont");
  assert.equal(normalizeLinkedIn("https://fr.linkedin.com/in/jean?trk=x"), "https://www.linkedin.com/in/jean");
  assert.equal(normalizeLinkedIn(""), null);
  assert.equal(normalizeLinkedIn("https://example.com/jean"), undefined);
  assert.equal(normalizeWebsite("acme.fr"), "https://acme.fr");
  assert.equal(normalizeWebsite("pas un site"), undefined);
  assert.deepEqual(parseCompanyId("947 352 373"), { siren: "947352373", siret: null });
  assert.deepEqual(parseCompanyId("93753219000025"), { siren: "937532190", siret: "93753219000025" });
  assert.deepEqual(parseCompanyId("https://www.pappers.fr/entreprise/transports-portmann-947352373"), { siren: "947352373", siret: null });
  assert.equal(parseCompanyId("12345"), undefined);
  assert.equal(parseCompanyId(""), null);
});

test("shrinkBlock: trims the middle of the CRM context, never the human guidance nor the final task", async () => {
  const { shrinkBlock } = await import("./ai");
  const { guidanceBlock } = await import("./guidance");
  const text = `IDENTITE\n${"contexte ".repeat(20_000)}\nRédige la réponse.${guidanceBlock("Proposer jeudi 14h")}`;
  const out = shrinkBlock(text, 0.3);
  assert.ok(out.length < text.length * 0.4);
  assert.ok(out.startsWith("IDENTITE"));
  assert.ok(out.includes("Rédige la réponse."));
  assert.ok(out.trimEnd().endsWith("Proposer jeudi 14h"));
  assert.ok(out.includes("contexte CRM tronqué"));
  assert.equal(shrinkBlock("court", 0.5), "court");
});

test("valorisation : jamais de prix inventé, grille à deux paliers réglable", async () => {
  const { surfaceEstimate } = await import("./deal-value");
  const keys = ["PRICE_M2_SMALL", "PRICE_M2_LARGE", "PRICE_LARGE_FROM_M2", "PRICE_MINIMUM", "PRICE_M2_ROOF"];
  keys.forEach((k) => delete process.env[k]);
  const roof = ["Démoussage / traitement de toiture"];
  assert.equal(surfaceEstimate({ services: roof, surfaceM2: 120 }).value, 0, "aucun tarif réglé");
  assert.equal(surfaceEstimate({ services: roof, surfaceM2: 120 }).priced, false);
  process.env.PRICE_M2_SMALL = "5"; process.env.PRICE_M2_LARGE = "4,5";
  assert.equal(surfaceEstimate({ services: roof, surfaceM2: null }).priced, false, "pas de surface, pas de prix");
  assert.ok(surfaceEstimate({ services: roof, surfaceM2: 99 }).label.includes("× 5 €"), "sous le seuil");
  assert.equal(surfaceEstimate({ services: roof, surfaceM2: 200 }).value, 900, "200 m² × 4,5 €");
  assert.equal(surfaceEstimate({ services: [], surfaceM2: 200 }).value, 900, "sans prestation précisée : grille de base");
  process.env.PRICE_MINIMUM = "1000";
  const e = surfaceEstimate({ services: roof, surfaceM2: 200 });
  assert.ok(e.value === 1000 && e.label.includes("minimum 1000 €"));
  process.env.PRICE_LARGE_FROM_M2 = "300";
  assert.ok(surfaceEstimate({ services: roof, surfaceM2: 250 }).label.includes("× 5 €"), "seuil réglable");
  process.env.PRICE_M2_ROOF = "12";
  assert.equal(surfaceEstimate({ services: roof, surfaceM2: 250 }).value, 3000, "tarif propre à la prestation");
  keys.forEach((k) => delete process.env[k]);
});

test("distance depuis Compiègne", async () => {
  const { distanceFromBase, haversineKm } = await import("./geo");
  const paris = distanceFromBase(48.8566, 2.3522);
  assert.ok(paris > 65 && paris < 80, `Paris à ${paris} km`);
  assert.equal(distanceFromBase(49.4179, 2.8261), 0);
  assert.equal(Math.round(haversineKm({ lat: 0, lng: 0 }, { lat: 0, lng: 1 })), 111);
});

test("type de client déduit du bâtiment déclaré sur le site", async () => {
  const { clientTypeFromBuilding } = await import("./lead-ingest");
  assert.equal(clientTypeFromBuilding("Maison individuelle", "Particulier"), "PARTICULIER");
  assert.equal(clientTypeFromBuilding("Immeuble"), "SYNDIC_COPRO");
  assert.equal(clientTypeFromBuilding("Bâtiment agricole"), "AGRICOLE");
  assert.equal(clientTypeFromBuilding("Monument / bâtiment patrimonial"), "PATRIMOINE");
  assert.equal(clientTypeFromBuilding("Bâtiment professionnel"), "ENTREPRISE");
  assert.equal(clientTypeFromBuilding("Autre", "Professionnel"), "ENTREPRISE");
});

test("titre d'opportunité lisible", async () => {
  const { dealTitle } = await import("./deal-sync");
  assert.equal(dealTitle({ firstName: "Marie", lastName: "Dupont", city: "Margny-lès-Compiègne", services: ["Démoussage / traitement de toiture"], surfaceM2: 120 }), "Démoussage / traitement de toiture — Marie Dupont, Margny-lès-Compiègne (120 m²)");
  assert.equal(dealTitle({ firstName: "Paul", lastName: "Martin", companyName: "Syndic Oise", services: [] }), "Nettoyage par drone — Syndic Oise");
});

test("chantier : validation stricte et dates converties", async () => {
  const { interventionInput, toData } = await import("./interventions");
  const ok = interventionInput.parse({ title: "Toiture Dupont", scheduledAt: "2026-12-03T09:00:00.000Z", amountHt: 1500, notes: "" });
  const data = toData(ok);
  assert.ok(data.scheduledAt instanceof Date);
  assert.equal(data.notes, null);
  assert.throws(() => interventionInput.parse({ title: "x" }));
  assert.throws(() => interventionInput.parse({ title: "Toiture", inconnu: 1 }));
  assert.throws(() => interventionInput.parse({ title: "Toiture", status: "PERDU" }));
});

test("équipes terrain : profil validé, équipiers, libellé de choix", async () => {
  const { teamMemberInput, teamMemberData } = await import("./team");
  const { assignableLabel } = await import("./team-shared");
  const { toData } = await import("./interventions");
  const ok = teamMemberInput.parse({ name: "Lucas Martin", email: " Lucas@Exemple.fr ", password: "abcdefgh1234", isContractor: true, contractorCompany: "Lucas Drone", baseCity: "" });
  assert.equal(ok.email, "lucas@exemple.fr");
  assert.equal(ok.role, "FIELD", "accès limité par défaut");
  assert.equal(teamMemberData(ok).baseCity, null);
  assert.ok(!("password" in teamMemberData(ok)), "le mot de passe n'est jamais copié tel quel");
  assert.throws(() => teamMemberInput.parse({ name: "X", email: "x@y.fr", role: "ADMIN" }), "on ne crée pas d'admin depuis l'écran équipes");
  assert.throws(() => teamMemberInput.parse({ name: "Y", email: "y@y.fr", password: "court12345" }), "mot de passe de moins de 12 caractères refusé");
  assert.deepEqual(toData({ title: "T", pilotId: "a", crewIds: ["a", "b", "b"] }, "create").crew, { connect: [{ id: "b" }] });
  assert.deepEqual(toData({ crewIds: [] }, "update").crew, { set: [] });
  const p = { id: "1", name: "Lucas", role: "FIELD" as const, isContractor: true, contractorCompany: "Lucas Drone", baseCity: "Noyon", skills: [], distanceKm: 23, busy: true };
  assert.equal(assignableLabel(p), "Lucas (Lucas Drone) — 23 km · déjà pris ce jour-là");
});

test("téléphone intégré : numéros au format international, issue technique d'un appel", async () => {
  const { normalizeE164, outcomeFromDial, xmlEscape } = await import("./voice");
  assert.equal(normalizeE164("06 12 34 56 78"), "+33612345678");
  assert.equal(normalizeE164("03.44.12.34.56"), "+33344123456");
  assert.equal(normalizeE164("+33 6 12 34 56 78"), "+33612345678");
  assert.equal(normalizeE164("0033612345678"), "+33612345678");
  assert.equal(normalizeE164("612345678"), "+33612345678");
  assert.equal(normalizeE164("12"), null);
  assert.equal(normalizeE164("pas un numéro"), null);
  assert.equal(normalizeE164(null), null);
  assert.equal(outcomeFromDial("completed", 42), "CONNECTED");
  assert.equal(outcomeFromDial("completed", 0), "NO_ANSWER");
  assert.equal(outcomeFromDial("busy", 0), "BUSY");
  assert.equal(outcomeFromDial("no-answer", 0), "NO_ANSWER");
  assert.equal(outcomeFromDial("failed", 0), "NO_ANSWER", "un échec technique n'est pas un faux numéro");
  assert.equal(xmlEscape(`a&b<"c">`), "a&amp;b&lt;&quot;c&quot;&gt;");
});

test("téléphone intégré : seules les requêtes signées par Twilio sont acceptées", async () => {
  const twilio = (await import("twilio")).default;
  const { validSignature } = await import("./voice");
  process.env.NEXTAUTH_URL = "https://crm.exemple.fr/";
  const params = { CallSid: "CA123", From: "client:user1", leadId: "lead1" };
  const url = "https://crm.exemple.fr/api/voice/twiml";
  const good = twilio.getExpectedTwilioSignature("jeton-de-test", url, params);
  // Derrière le proxy Railway, l'URL vue par l'app est interne : on vérifie bien sur l'URL publique
  const req = (sig?: string) => new Request("http://0.0.0.0:8080/api/voice/twiml", { method: "POST", headers: sig ? { "x-twilio-signature": sig } : {} });
  assert.equal(validSignature("jeton-de-test", req(good), params), true);
  assert.equal(validSignature("jeton-de-test", req(good), { ...params, leadId: "autre" }), false, "paramètre modifié");
  assert.equal(validSignature("autre-jeton", req(good), params), false, "jeton d'un autre compte");
  assert.equal(validSignature("jeton-de-test", req("faux"), params), false);
  assert.equal(validSignature("jeton-de-test", req(), params), false, "sans signature");
  assert.equal(validSignature("", req(good), params), false, "sans compte réglé");
  delete process.env.NEXTAUTH_URL;
});

test("téléphone intégré : format des identifiants Twilio saisis dans le CRM", async () => {
  const { isAccountSid, isAuthToken } = await import("./voice");
  assert.equal(isAccountSid(`AC${"a1".repeat(16)}`), true);
  assert.equal(isAccountSid(`SK${"a1".repeat(16)}`), false, "une clé API n'est pas un compte");
  assert.equal(isAccountSid("AC123"), false);
  assert.equal(isAuthToken("0f".repeat(16)), true);
  assert.equal(isAuthToken("trop-court"), false);
});
