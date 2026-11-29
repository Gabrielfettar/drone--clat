'use strict';
// Serveur de démonstration SANS Twilio : données fictives + appels simulés.
// Lancer : node test/demo.js  puis ouvrir http://localhost:3100
const os = require('os');
const fs = require('fs');
const path = require('path');
const { Store } = require('../lib/store');
const { createApp } = require('../server');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dialer-demo-'));
const store = new Store(dir);

const PRENOMS = ['Laurent', 'Sophie', 'Patricia', 'Claude', 'Marion', 'Julien', 'Nadia', 'Thomas', 'Isabelle', 'Karim', 'Céline', 'Olivier', 'Aurélie', 'Mathieu', 'Sandrine', 'Nicolas', 'Émilie', 'Franck', 'Valérie', 'Stéphane'];
const NOMS = ['Martin', 'Bernard', 'Dubois', 'Moreau', 'Laurent', 'Simon', 'Michel', 'Lefebvre', 'Leroy', 'Roux', 'David', 'Bertrand', 'Morel', 'Fournier', 'Girard', 'Bonnet', 'Dupont', 'Lambert', 'Fontaine', 'Rousseau'];
const SOCS = ['Atelier Durand', 'BTP Rhône', 'Menuiserie Alpine', 'Cabinet Lumen', 'Transports Vidal', 'Clinique des Lilas', 'Agence Horizon', 'Plomberie Sud', 'Garage du Centre', 'Imprimerie Leduc', 'Batiself', 'Ocea Conseil'];
const FONCTIONS = ['Gérant', 'Président', 'Directeur général', 'DRH', 'Responsable travaux'];
const VILLES = ['Lyon', 'Nantes', 'Lille', 'Bordeaux', 'Marseille', 'Toulouse', 'Rennes', 'Grenoble'];
let seed = 7;
const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
const pick = a => a[Math.floor(rnd() * a.length)];

function csv(n, start) {
  const rows = ['Prénom;Nom;Société;Fonction;Ville;Téléphone;Effectif'];
  for (let i = 0; i < n; i++) rows.push([pick(PRENOMS), pick(NOMS), pick(SOCS), pick(FONCTIONS), pick(VILLES), '06' + String(start + i * 7919).padStart(8, '0').slice(-8), 10 + Math.floor(rnd() * 40)].join(';'));
  return rows.join('\n');
}
store.importCsv(csv(180, 11000000), 'export_btp_rhone_alpes.csv');
store.importCsv(csv(946, 20000000), 'export_1000_nouvelles_pme.csv');

// Historique fictif sur 12 jours
const now = Date.now();
const outcomes = ['pas_de_reponse', 'pas_de_reponse', 'pas_de_reponse', 'pas_de_reponse', 'machine_rapide', 'connecte', 'abandonne', 'messagerie', 'occupe'];
const list = store.contacts.filter(c => c.listId === store.settings.activeListId);
let k = 0;
for (let d = 11; d >= 0; d--) {
  const day = new Date(now - d * 86400000); day.setHours(0, 0, 0, 0);
  if (day.getDay() === 0) continue;
  const nCalls = d === 0 ? 90 : 120 + Math.floor(rnd() * 160);
  const sStart = day.getTime() + 9 * 3600000;
  store.sessions.push({ start: new Date(sStart).toISOString(), end: new Date(sStart + (nCalls / 34) * 3600000).toISOString() });
  for (let i = 0; i < nCalls; i++) {
    const c = list[k++ % list.length];
    const hour = 9 + Math.floor(rnd() * 9);
    const at = new Date(day.getTime() + hour * 3600000 + rnd() * 3600000);
    if (at.getTime() > now) continue;
    let o = pick(outcomes);
    if ((hour === 12 || hour === 17) && rnd() < 0.15) o = 'connecte';
    const dur = o === 'connecte' ? 40 + Math.floor(rnd() * 140) : (o === 'messagerie' ? 6 : (o === 'machine_rapide' || o === 'abandonne' ? 1 : 0));
    store.calls.push({ id: ++store.callSeq, at: at.toISOString(), batch: 0, listId: c.listId, contactId: c.id, name: c.name, company: c.company, phone: c.phone, twilioStatus: o === 'pas_de_reponse' ? 'canceled' : 'completed', outcome: o, ringDelay: o === 'pas_de_reponse' ? null : Math.round((o === 'machine_rapide' ? rnd() * 2 : 3 + rnd() * 9) * 10) / 10, duration: dur });
    c.attempts++; c.lastOutcome = o; c.lastCallAt = at.toISOString(); c.status = o === 'connecte' ? 'joint' : 'non_joint';
    if (o === 'connecte') {
      const r = rnd();
      c.disposition = r < 0.12 ? 'rdv' : r < 0.35 ? 'a_suivre' : r < 0.8 ? 'pas_interesse' : 'mauvais_contact';
      c.dispositionAt = at.toISOString();
      if (c.disposition === 'rdv') {
        const rd = new Date(now + Math.floor(rnd() * 6 - 1) * 86400000); rd.setHours(9 + Math.floor(rnd() * 8), rnd() < 0.5 ? 0 : 30, 0, 0);
        c.rdvAt = rnd() < 0.85 ? rd.toISOString() : null;
      }
    }
  }
}
store.saveNow();

// Faux Twilio : sonnerie après 0,8 s, un décroché "humain" après ~3,5 s sur la 1re ligne de chaque lot
let engine;
let n = 0;
const fake = {
  calls: Object.assign(sid => ({ update: async p => {
    const call = live.get(sid);
    if (call && !call.done) { call.done = true; setTimeout(() => engine.onStatus({ ...call.q, callSid: sid, callStatus: p.status === 'completed' ? 'completed' : 'canceled', callDuration: p.status === 'completed' ? 42 : 0 }), 200); }
    return {};
  } }), {
    create: async p => {
      const sid = 'CAdemo' + (++n);
      const u = new URL(p.url);
      const q = { batchId: u.searchParams.get('b'), contactId: u.searchParams.get('c') };
      live.set(sid, { q, done: false });
      const idx = n % 3;
      setTimeout(() => engine.onStatus({ ...q, callSid: sid, callStatus: 'ringing' }), 800 + idx * 300);
      if (idx === 1) setTimeout(() => { if (!live.get(sid).done) engine.onAnswer({ ...q, callSid: sid }); }, 4300);
      return { sid };
    },
  }),
};
const live = new Map();
const { app, engine: e } = createApp({ client: fake, store, config: { publicUrl: 'https://demo.invalid', callerId: '+33757592030', validate: false, password: '', accountSid: 'ACdemo', apiKeySid: 'SKdemo', apiKeySecret: 'secret', appSid: 'APdemo' } });
engine = e;
app.listen(Number(process.env.PORT || 3100), () => console.log('Démo prête sur http://localhost:' + (process.env.PORT || 3100)));
