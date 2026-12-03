import { test } from "node:test";
import assert from "node:assert/strict";
import { counterpartAddresses, extractAddresses, formatDelay, mailOriginLabel, mailStats, replySubject } from "./mail-history-core";
import { buildProposalEmail, missingForQuote } from "./proposal-email-core";

const h = (iso: string) => new Date(`2026-12-01T${iso}:00Z`);

test("adresses : champ « À » avec noms, doublons et majuscules", () => {
  assert.deepEqual(extractAddresses("Jean <Jean@Exemple.fr>, jean@exemple.fr; b@c.com"), ["jean@exemple.fr", "b@c.com"]);
  assert.deepEqual(extractAddresses(null), []);
  assert.deepEqual(counterpartAddresses({ direction: "IN", fromEmail: "client@x.fr", toEmail: "contact@drone-eclat.fr" }), ["client@x.fr"]);
  assert.deepEqual(counterpartAddresses({ direction: "OUT", fromEmail: "contact@drone-eclat.fr", toEmail: "client@x.fr" }), ["client@x.fr"]);
});

test("indicateurs : délai de réponse et mail en attente", () => {
  const s = mailStats([
    { direction: "IN", receivedAt: h("08:00") },
    { direction: "IN", receivedAt: h("09:00") }, // relance du client : on mesure depuis le premier mail
    { direction: "OUT", receivedAt: h("10:00") },
    { direction: "IN", receivedAt: h("12:00"), isAutomated: true }, // accusé de réception : ignoré
    { direction: "IN", receivedAt: h("14:00") },
    { direction: "OUT", receivedAt: h("15:00") },
    { direction: "IN", receivedAt: h("16:00") },
    { direction: "IN", receivedAt: h("16:30"), isWarmup: true },
  ], h("20:00"));
  assert.equal(s.received, 5);
  assert.equal(s.sent, 2);
  assert.equal(s.avgResponseHours, 1.5); // (2 h + 1 h) / 2
  assert.equal(s.awaitingReply, true);
  assert.equal(s.waitingHours, 4);
  assert.equal(s.responses, 2);
});

test("indicateurs : fil à jour, fil vide", () => {
  const s = mailStats([{ direction: "IN", receivedAt: h("08:00") }, { direction: "OUT", receivedAt: h("08:30") }]);
  assert.equal(s.awaitingReply, false);
  assert.equal(s.waitingHours, null);
  assert.equal(s.avgResponseHours, 0.5);
  const empty = mailStats([]);
  assert.equal(empty.received, 0);
  assert.equal(empty.avgResponseHours, null);
});

test("libellés et objet de réponse", () => {
  assert.equal(formatDelay(0.25), "15 min");
  assert.equal(formatDelay(5), "5 h");
  assert.equal(formatDelay(60), "2,5 j");
  assert.equal(formatDelay(null), "—");
  assert.equal(replySubject("Demande de devis"), "Re: Demande de devis");
  assert.equal(replySubject("RE: Demande"), "RE: Demande");
  assert.equal(mailOriginLabel("MAILBOX_SENT", "OUT"), "Écrit depuis la messagerie");
  assert.equal(mailOriginLabel(null, "IN"), "Reçu");
});

const base = { tradeName: "Drone Éclat", firstName: "Marie", lastName: "Durand", civility: "Mme" };

test("proposition : sans devis ni grille, aucun prix et la liste de ce qui manque", () => {
  const p = buildProposalEmail({ ...base, services: ["Démoussage / traitement de toiture"], city: "Compiègne" });
  assert.equal(p.priced, "NONE");
  assert.doesNotMatch(p.body, /€/);
  assert.match(p.body, /Bonjour Mme Durand,/);
  assert.match(p.body, /photos/);
  assert.match(p.body, /surface/);
  assert.match(p.subject, /Compiègne/);
});

test("proposition : montant du devis repris à l'identique, avec lien s'il est envoyé", () => {
  const p = buildProposalEmail({
    ...base, clientType: "PARTICULIER", building: "Maison individuelle", surfaceM2: 120, photosReceived: true, city: "Senlis", streetAddress: "1 rue X",
    services: ["Nettoyage de façade"],
    quote: { number: "DEV-2026-0007", title: "Façade", totalHtCents: 123456, totalTtcCents: 135802, status: "SENT", validUntil: new Date("2027-01-15T12:00:00Z"), link: "https://crm/devis/abc" },
  });
  assert.equal(p.priced, "QUOTE");
  assert.match(p.body, /1 234,56 € HT/);
  assert.match(p.body, /1 358,02 € TTC/);
  assert.match(p.body, /DEV-2026-0007/);
  assert.match(p.body, /https:\/\/crm\/devis\/abc/);
  assert.match(p.body, /TVA peut être ramenée à 10 %/);
  assert.doesNotMatch(p.body, /il nous manque/);
});

test("proposition : estimation de la grille présentée comme indicative, pas de TVA réduite pour un pro", () => {
  const p = buildProposalEmail({ ...base, clientType: "ENTREPRISE", building: "Bâtiment professionnel", surfaceM2: 800, estimateEuros: 2400, services: ["Entretien de bardage"] });
  assert.equal(p.priced, "ESTIMATE");
  assert.match(p.body, /2 400 € HT/);
  assert.match(p.body, /indicatif/);
  assert.doesNotMatch(p.body, /TVA/);
});

test("ce qui manque pour chiffrer", () => {
  assert.deepEqual(missingForQuote({ surfaceM2: 100, photosReceived: true, city: "Noyon", services: ["Toiture"] }), []);
  assert.equal(missingForQuote({}).length, 4);
});
