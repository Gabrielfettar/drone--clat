'use strict';
// Simulation sans Twilio : vérifie la logique du moteur et les réponses TwiML.
// Lancer : npm test
const assert = require('assert');
const os = require('os');
const fs = require('fs');
const path = require('path');
const { Store } = require('../lib/store');
const { Engine } = require('../lib/engine');
const { createApp } = require('../server');
const { normalizeFrPhone } = require('../lib/phone');

let clock = 1_000_000;
const now = () => clock;
const tick = s => { clock += s * 1000; };

function fakeClient() {
  const calls = [];
  const updates = [];
  let n = 0;
  const api = {
    calls: Object.assign(sid => ({ update: async p => { updates.push({ sid, ...p }); return {}; } }), {
      create: async p => { const sid = 'CA' + (++n); calls.push({ sid, ...p }); return { sid }; },
    }),
  };
  return { api, calls, updates };
}

const flush = () => new Promise(r => setImmediate(r));
const form0 = () => ({ 'Content-Type': 'application/x-www-form-urlencoded' });
const q = url => Object.fromEntries(new URL(url).searchParams);

(async () => {
  // --- Numéros ---
  assert.strictEqual(normalizeFrPhone('06 12 34 56 78'), '+33612345678');
  assert.strictEqual(normalizeFrPhone('+33 (0)6 12 34 56 78'), '+33612345678');
  assert.strictEqual(normalizeFrPhone('0033612345678'), '+33612345678');
  assert.strictEqual(normalizeFrPhone('612345678'), '+33612345678');
  assert.strictEqual(normalizeFrPhone('33612345678'), '+33612345678');
  assert.strictEqual(normalizeFrPhone('01.42.00.00.00'), '+33142000000');
  assert.strictEqual(normalizeFrPhone('+44 20 7946 0000'), null);
  assert.strictEqual(normalizeFrPhone('08 00 00 00 00'), null);
  assert.strictEqual(normalizeFrPhone('abc'), null);
  console.log('✓ normalisation des numéros');

  // --- Import CSV ---
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dialer-'));
  const store = new Store(dir);
  const csv = '﻿Prénom;Nom;Société;Téléphone;Ville\n' +
    'Jean;Martin;Alpha SAS;06 11 11 11 11;Paris\n' +
    'Paul;Durand;Beta;0622222222;Lyon\n' +
    'Marie;Petit;"Gamma; Fils";+33633333333;Lille\n' +
    'Luc;Moreau;Delta;0644444444;Nantes\n' +
    'Eva;Roux;Epsilon;0655555555;Nice\n' +
    'Tom;Blanc;Zeta;0666666666;Metz\n' +
    'X;Y;Dup;06 11 11 11 11;Paris\n' +
    'Bad;Num;Err;12345;Paris\n';
  const imp = store.importCsv(csv);
  assert.deepStrictEqual([imp.added, imp.duplicates, imp.invalid], [6, 1, 1]);
  assert.strictEqual(store.get(1).name, 'Jean Martin');
  assert.strictEqual(store.get(3).company, 'Gamma; Fils');
  console.log('✓ import CSV (', imp.added, 'ajoutés, 1 doublon, 1 invalide )');
  assert.ok(store.updateContact(1, { name: 'Jean-Pierre Martin', company: 'Alpha Group', phone: '07 11 11 11 11', email: 'jp@alpha.fr' }).ok);
  assert.strictEqual(store.get(1).phone, '+33711111111');
  assert.strictEqual(store.get(1).company, 'Alpha Group');
  assert.strictEqual(store.get(1).fields.email, 'jp@alpha.fr');
  assert.ok(store.updateContact(1, { phone: '123' }).error, 'numéro invalide refusé');
  assert.ok(store.updateContact(1, { phone: '0622222222' }).error, 'doublon refusé');
  console.log('✓ modification de contact (nom, société, téléphone, e-mail)');

  // --- Moteur ---
  const fc = fakeClient();
  const events = [];
  const engine = new Engine({ client: fc.api, store, config: { publicUrl: 'https://test.ngrok.app', callerId: '+33757000000' }, broadcast: (t, d) => events.push([t, d]), now, log: { error() {} } });
  const status = (call, st, extra = {}) => { const p = q(call.statusCallback); engine.onStatus({ batchId: p.b, contactId: p.c, callSid: call.sid, callStatus: st, ...extra }); };
  const answer = call => { const p = q(call.url); return engine.onAnswer({ batchId: p.b, contactId: p.c, callSid: call.sid }); };

  assert.ok(engine.start().error, 'refuse de démarrer sans casque');
  engine.setAgentReady(true);
  engine.start();
  await flush();
  assert.strictEqual(fc.calls.length, 3);
  assert.ok(fc.calls.every(c => c.from === '+33757000000' && c.url.includes('/twiml/prospect')));
  const [A, B, C] = fc.calls;
  ['ringing'].forEach(s => { status(A, s); status(B, s); status(C, s); });

  tick(1.2);
  let r = answer(A);
  assert.strictEqual(r.action, 'hangup'); assert.strictEqual(r.reason, 'machine_rapide');
  console.log('✓ décroché à 1,2 s => machine, raccroché');

  tick(2.8); // B décroche à 4 s
  r = answer(B);
  assert.strictEqual(r.action, 'join');
  assert.ok(r.room.startsWith('salle-'));
  console.log('✓ décroché à 4 s => connecté à l\'agent');

  tick(1);
  r = answer(C);
  assert.strictEqual(r.action, 'hangup'); assert.strictEqual(r.reason, 'agent_occupe');
  console.log('✓ deuxième décroché pendant que l\'agent est en ligne => raccroché (abandon compté)');

  // L'agent entend une messagerie sur B
  engine.markVoicemail();
  await flush();
  assert.ok(fc.updates.some(u => u.sid === B.sid && u.status === 'completed'));
  status(A, 'completed', { callDuration: 1 });
  status(B, 'completed', { callDuration: 6 });
  status(C, 'completed', { callDuration: 1 });
  await new Promise(res => setTimeout(res, 400)); // lot suivant lancé
  assert.strictEqual(store.get(2).lastOutcome, 'messagerie');
  assert.strictEqual(store.get(1).lastOutcome, 'machine_rapide');
  assert.strictEqual(store.get(3).lastOutcome, 'abandonne');
  assert.strictEqual(fc.calls.length, 6, 'lot n°2 lancé automatiquement');
  console.log('✓ répondeur => coupé, lot terminé, lot n°2 lancé automatiquement');

  // Lot 2 : D humain, E et F sonnent encore
  const [D, E, F] = fc.calls.slice(3);
  [D, E, F].forEach(c => status(c, 'ringing'));
  tick(5);
  assert.strictEqual(answer(D).action, 'join');
  engine.confirmHuman(); // l'agent a parlé
  await flush();
  assert.ok(fc.updates.some(u => u.sid === E.sid && u.status === 'canceled'));
  assert.ok(fc.updates.some(u => u.sid === F.sid && u.status === 'canceled'));
  status(E, 'canceled'); status(F, 'canceled');
  assert.strictEqual(store.get(5).status, 'nouveau', 'E remis en file');
  assert.strictEqual(store.get(5).attempts, 0, 'tentative non comptée');
  console.log('✓ humain confirmé => autres lignes annulées et remises en file');

  tick(60);
  status(D, 'completed', { callDuration: 62 });
  assert.strictEqual(engine.pendingDisposition, 4);
  const before = fc.calls.length;
  await new Promise(res => setTimeout(res, 400));
  assert.strictEqual(fc.calls.length, before, 'attend la qualification avant le lot suivant');
  engine.setDisposition(4, 'rdv', 'RDV jeudi 10h');
  await new Promise(res => setTimeout(res, 400));
  assert.strictEqual(store.get(4).disposition, 'rdv');
  assert.ok(fc.calls.length > before, 'lot suivant lancé après qualification');
  console.log('✓ fin de conversation => qualification demandée, puis lot suivant');

  // Lot 3 : personne ne décroche => coupure à maxRing
  store.updateSettings({ maxRing: 5 });
  const lot3 = fc.calls.slice(before);
  lot3.forEach(c => status(c, 'ringing'));
  await new Promise(res => setTimeout(res, 5200));
  assert.ok(lot3.every(c => fc.updates.some(u => u.sid === c.sid && u.status === 'canceled')));
  console.log('✓ pas de décroché => annulé à', store.settings.maxRing, 's de sonnerie');

  const snap = engine.snapshot();
  assert.ok(snap.stats.composes >= 8);

  // Agenda, statistiques, historique, appel manuel
  engine.setDisposition(4, 'rdv', 'RDV jeudi', '2026-11-12T10:00:00.000Z');
  assert.strictEqual(store.rdvs().length, 1);
  const st = store.stats({});
  assert.strictEqual(st.totals.rdv, 1);
  assert.ok(st.totals.appels >= 4 && st.totals.connectes >= 1, JSON.stringify(st.totals));
  assert.ok(store.history({ contactId: 4 }).length === 1);
  assert.ok(engine.callContact(6).error, 'refuse un appel manuel pendant un lot');
  assert.ok(engine.setDisposition(4, 'nimporte').error);
  console.log('✓ RDV dans l\'agenda, statistiques, historique par contact');

  // Détection de répondeur (AMD asynchrone)
  {
    const st3 = new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'dialer3-')));
    st3.importCsv('tel\n0611111111\n0622222222\n0633333333\n', 'amd');
    const f3 = fakeClient();
    const e3 = new Engine({ client: f3.api, store: st3, config: { publicUrl: 'https://t.app', callerId: '+33757000000' }, broadcast() {}, now, log: { error() {} } });
    const s3 = (call, st, extra = {}) => { const p = q(call.statusCallback); e3.onStatus({ batchId: p.b, contactId: p.c, callSid: call.sid, callStatus: st, ...extra }); };
    const a3 = call => { const p = q(call.url); return e3.onAnswer({ batchId: p.b, contactId: p.c, callSid: call.sid }); };
    const amd3 = (call, v) => { const p = q(call.url); e3.onAmd({ batchId: p.b, contactId: p.c, callSid: call.sid, answeredBy: v }); };
    e3.setAgentReady(true); e3.start(); await flush();
    const [X, Y, Z] = f3.calls;
    assert.ok(X.machineDetection === 'Enable' && X.asyncAmd === 'true' && X.asyncAmdStatusCallback.includes('/twilio/amd'));
    [X, Y, Z].forEach(c => s3(c, 'ringing'));
    tick(4);
    assert.strictEqual(a3(X).action, 'join');           // refus à 4 s => messagerie qui décroche
    amd3(X, 'machine_start');                            // Twilio détecte la messagerie
    await flush();
    assert.ok(f3.updates.some(u => u.sid === X.sid && u.status === 'completed'), 'messagerie coupée');
    assert.strictEqual(e3.batch.winner, null);
    tick(1);
    assert.strictEqual(a3(Y).action, 'join', 'le décroché suivant est passé à l\'agent');
    amd3(Y, 'human');
    await flush();
    assert.ok(e3.batch.confirmed, 'humain confirmé automatiquement');
    assert.ok(f3.updates.some(u => u.sid === Z.sid && u.status === 'canceled'), 'autres lignes annulées');
    // Après confirmation manuelle (Espace), un faux verdict "machine" ne coupe plus
    e3.confirmHuman(true);
    amd3(Y, 'machine_start');
    assert.strictEqual(e3.batch.winner, st3.contacts[1].id);
    e3.shutdown();
    console.log('✓ détection de répondeur : messagerie coupée seule, humain confirmé seul');
  }
  engine.shutdown();

  // --- Routes TwiML ---
  const fc2 = fakeClient();
  const store2 = new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'dialer2-')));
  store2.importCsv('tel\n0611111111\n0622222222\n');
  const { app, engine: eng2 } = createApp({ client: fc2.api, store: store2, config: { publicUrl: 'https://t.ngrok.app', callerId: '+33757000000', validate: false, accountSid: 'AC1', apiKeySid: 'SK1', apiKeySecret: 'sec', appSid: 'AP1',
    users: [{ name: 'Adam', id: 'adam', callerId: '+33757000000', password: 'pw' }, { name: 'Gabriel', id: 'gabriel', callerId: '+33611223344', password: 'pw2' }] } });
  const srv = app.listen(0);
  const base = `http://127.0.0.1:${srv.address().port}`;
  const auth = { Authorization: 'Basic ' + Buffer.from('adam:pw').toString('base64') };
  const authG = { Authorization: 'Basic ' + Buffer.from('Gabriel:pw2').toString('base64') };
  const form = { 'Content-Type': 'application/x-www-form-urlencoded' };
  let res = await fetch(base + '/', { redirect: 'manual' });
  assert.strictEqual(res.status, 302);
  assert.strictEqual(res.headers.get('location'), '/login');
  assert.ok((await (await fetch(base + '/login')).text()).includes('Se connecter'));
  // Connexion par la page : mauvais puis bon mot de passe
  let lg = await fetch(base + '/login', { method: 'POST', redirect: 'manual', headers: form0(), body: 'user=Adam&password=faux' });
  assert.ok(lg.headers.get('location').startsWith('/login?e=1'));
  lg = await fetch(base + '/login', { method: 'POST', redirect: 'manual', headers: form0(), body: 'user=adam&password=pw' });
  const ck = lg.headers.get('set-cookie').split(';')[0];
  assert.ok(ck.startsWith('dsess='));
  assert.strictEqual((await (await fetch(base + '/api/me', { headers: { cookie: ck } })).json()).name, 'Adam');
  assert.strictEqual((await fetch(base + '/api/me', { headers: { cookie: ck.slice(0, -3) + 'xyz' } })).status, 401, 'cookie falsifié refusé');
  console.log('✓ page de connexion : mauvais mot de passe refusé, session par cookie, cookie falsifié refusé');
  res = await fetch(base + '/', { headers: auth });
  assert.strictEqual(res.status, 200);
  res = await fetch(base + '/vendor/twilio.min.js', { headers: auth });
  assert.strictEqual(res.status, 200);
  res = await fetch(base + '/api/token', { headers: auth });
  assert.ok((await res.json()).token.split('.').length === 3);
  assert.strictEqual((await fetch(base + '/api/me', { headers: { Authorization: 'Basic ' + Buffer.from('adam:pw2').toString('base64') } })).status, 401, 'mauvais mot de passe refusé');
  const me = await (await fetch(base + '/api/me', { headers: authG })).json();
  assert.strictEqual(me.callerId, '+33611223344');
  res = await fetch(base + '/twiml/agent', { method: 'POST', headers: form, body: 'CallSid=CAagent&From=client%3Aadam' });
  const agentXml = await res.text();
  assert.ok(/<Conference[^>]*endConferenceOnExit="true"[^>]*>salle-\d+<\/Conference>/.test(agentXml), agentXml);
  await fetch(base + '/api/agent', { method: 'POST', headers: { ...auth, 'Content-Type': 'application/json' }, body: '{"ready":true}' });
  // Gabriel essaie pendant la session d'Adam
  const gx = await (await fetch(base + '/twiml/agent', { method: 'POST', headers: form, body: 'CallSid=CAg&From=client%3Agabriel' })).text();
  assert.ok(gx.includes('Adam est déjà en appel') && gx.includes('<Hangup'), gx);
  const gs = await fetch(base + '/api/start', { method: 'POST', headers: authG });
  assert.strictEqual(gs.status, 409);
  assert.ok((await gs.json()).error.includes('Non, Adam est en appel'));
  // Gabriel importe un CSV pendant la session d'Adam : accepté, sans changer le fichier appelé
  const activeBefore = store2.settings.activeListId;
  const gi = await (await fetch(base + '/api/lists/import?name=gabriel.csv', { method: 'POST', headers: { ...authG, 'Content-Type': 'text/csv' }, body: 'tel\n0644444444\n' })).json();
  assert.strictEqual(gi.added, 1);
  assert.strictEqual(store2.settings.activeListId, activeBefore, 'le fichier appelé par Adam ne change pas');
  assert.strictEqual(store2.lists.find(l => l.id === gi.listId).importedBy, 'Gabriel');
  const gsel = await fetch(base + `/api/lists/${gi.listId}/select`, { method: 'POST', headers: authG });
  assert.strictEqual(gsel.status, 409, 'Gabriel ne peut pas changer le fichier appelé');
  console.log('✓ équipe : import ouvert à tous pendant une session, seul l\'appel est verrouillé');
  await fetch(base + '/api/start', { method: 'POST', headers: auth });
  await flush(); await flush();
  const call = fc2.calls[0];
  const qs = new URL(call.url).search;
  await fetch(base + '/twilio/status' + qs, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: `CallSid=${call.sid}&CallStatus=ringing` });
  await new Promise(r2 => setTimeout(r2, 3100));
  res = await fetch(base + '/twiml/prospect' + qs, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: `CallSid=${call.sid}` });
  const pxml = await res.text();
  assert.ok(/<Conference[^>]*endConferenceOnExit="false"/.test(pxml), pxml);
  assert.strictEqual(call.from, '+33757000000', 'appelle avec le 07 d\'Adam');
  console.log('✓ routes : mot de passe, jeton casque, TwiML agent et prospect');
  // Navigateur d'Adam fermé : Twilio signale la fin du casque => dialer libéré pour Gabriel
  await fetch(base + '/twilio/agent-status', { method: 'POST', headers: form, body: 'CallSid=CAagent&CallStatus=completed' });
  assert.strictEqual(eng2.session.user, null);
  const gx2 = await (await fetch(base + '/twiml/agent', { method: 'POST', headers: form, body: 'CallSid=CAg2&From=client%3Agabriel' })).text();
  assert.ok(gx2.includes('<Conference'), gx2);
  assert.strictEqual(eng2.session.callerId, '+33611223344');
  console.log('✓ casque fermé => dialer libéré, Gabriel appelle avec son propre 07');
  res = await fetch(base + '/api/export.csv', { headers: auth });
  assert.ok((await res.text()).includes('06 11 11 11 11'));
  eng2.shutdown();
  srv.close();
  console.log('\nTous les tests sont passés.');
  process.exit(0);
})().catch(e => { console.error('✗ ÉCHEC :', e); process.exit(1); });
