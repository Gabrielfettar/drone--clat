'use strict';
require('dotenv').config();
const path = require('path');
const fs = require('fs');
const express = require('express');
const twilio = require('twilio');
const { Store } = require('./lib/store');
const { Engine } = require('./lib/engine');
const crmLink = require('./lib/crm-link');

const DATA_DIR = process.env.DATA_DIR || process.env.RAILWAY_VOLUME_MOUNT_PATH || path.join(__dirname, 'data');
const slug = n => String(n || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/g, '');

// USERS=Gabriel:+33612345678:motdepasse1,Paul:+33698765432:motdepasse2
function parseUsers(raw) {
  return String(raw || '').split(/[,\n]/).map(x => x.trim()).filter(Boolean).map(entry => {
    const [name, callerId, ...rest] = entry.split(':');
    return { name: name.trim(), id: slug(name), callerId: (callerId || '').replace(/\s/g, ''), password: rest.join(':').trim() };
  });
}

function createApp({ client, config, store, log = console }) {
  const app = express();
  // Un seul proxy devant l'app (Railway ou ngrok) : req.ip = vraie adresse du client, impossible à falsifier
  // par un en-tête X-Forwarded-For, et req.protocol = https (nécessaire pour vérifier la signature Twilio).
  app.set('trust proxy', 1);

  // ---------- Événements temps réel (SSE) ----------
  const clients = new Set();
  const broadcast = (type, data) => {
    const msg = `event: ${type}\ndata: ${JSON.stringify(data)}\n\n`;
    for (const res of clients) res.write(msg);
  };
  const engine = new Engine({ client, store, config, broadcast, log });
  const users = config.users && config.users.length
    ? config.users
    : [{ name: 'Moi', id: 'moi', callerId: config.callerId, password: config.password || '' }];
  const userById = id => users.find(u => u.id === slug(id));
  // Rafraîchit les compteurs de sonnerie à l'écran
  const ticker = setInterval(() => { if (clients.size && engine.batch && !engine.batch.done) engine.emit(); }, 500);
  ticker.unref();

  // ---------- Webhooks Twilio (protégés par signature) ----------
  const twilioHook = [
    express.urlencoded({ extended: false }),
    config.validate ? twilio.webhook(config.authToken) : (req, res, next) => next(),
  ];
  const xml = (res, vr) => res.type('text/xml').send(vr.toString());

  // Le casque de l'agent (navigateur) rejoint la salle de conférence — une seule personne à la fois
  app.post('/twiml/agent', twilioHook, (req, res) => {
    const vr = new twilio.twiml.VoiceResponse();
    const u = userById(String(req.body.From || '').replace(/^client:/, ''));
    if (!u) { vr.say({ language: 'fr-FR' }, 'Utilisateur inconnu.'); vr.hangup(); return xml(res, vr); }
    const r = engine.claimAgent(u, req.body.CallSid);
    if (!r.ok) {
      vr.say({ language: 'fr-FR' }, `${r.user} est déjà en appel.`);
      vr.hangup();
      return xml(res, vr);
    }
    vr.dial().conference({
      beep: false, startConferenceOnEnter: true, endConferenceOnExit: true, waitUrl: '',
    }, engine.roomName());
    xml(res, vr);
  });

  // Fin du casque (navigateur fermé, coupure réseau…) : libère le dialer pour les autres
  app.post('/twilio/agent-status', twilioHook, (req, res) => {
    if (['completed', 'failed', 'busy', 'no-answer', 'canceled'].includes(req.body.CallStatus)) engine.releaseAgent(req.body.CallSid);
    res.type('text/xml').send('<Response/>');
  });

  // Un prospect vient de décrocher
  app.post('/twiml/prospect', twilioHook, (req, res) => {
    const r = engine.onAnswer({ batchId: req.query.b, contactId: req.query.c, callSid: req.body.CallSid });
    const vr = new twilio.twiml.VoiceResponse();
    if (r.action === 'join') {
      vr.dial().conference({
        beep: false, startConferenceOnEnter: true, endConferenceOnExit: false, waitUrl: '',
      }, r.room);
    } else {
      vr.hangup();
    }
    xml(res, vr);
  });

  app.post('/twilio/amd', twilioHook, (req, res) => {
    engine.onAmd({ batchId: req.query.b, contactId: req.query.c, callSid: req.body.CallSid, answeredBy: req.body.AnsweredBy });
    res.type('text/xml').send('<Response/>');
  });

  app.post('/twilio/status', twilioHook, (req, res) => {
    engine.onStatus({
      batchId: req.query.b, contactId: req.query.c, callSid: req.body.CallSid,
      callStatus: req.body.CallStatus, callDuration: req.body.CallDuration,
    });
    res.type('text/xml').send('<Response/>');
  });

  app.get('/healthz', (req, res) => res.send('ok'));

  // ---------- Lots de leads envoyés par le CRM (signés, sans session) ----------
  app.post('/api/crm/batches', express.raw({ type: '*/*', limit: '2mb' }), (req, res) => {
    const raw = req.body ? req.body.toString('utf8') : '';
    if (!crmLink.verify(req.headers['x-crm-timestamp'], raw, req.headers['x-crm-signature'])) {
      return res.status(401).json({ error: 'Signature invalide' });
    }
    let body;
    try { body = JSON.parse(raw); } catch { return res.status(400).json({ error: 'JSON invalide' }); }
    const r = store.importCrmContacts(body.contacts, body.name);
    engine.emit();
    res.json(r);
  });

  // ---------- Connexion : page de login + cookie de session signé ----------
  const crypto = require('crypto');
  const secret = config.sessionSecret || crypto.createHash('sha256').update(String(config.authToken || config.apiKeySecret || 'dialer') + ':session').digest('hex');
  const sign = v => crypto.createHmac('sha256', secret).update(v).digest('base64url');
  const makeCookie = u => { const v = `${u.id}.${Date.now() + 30 * 86400000}`; return `${v}.${sign(v)}`; };
  const readCookie = req => {
    const m = /(?:^|;\s*)dsess=([^;]+)/.exec(req.headers.cookie || '');
    if (!m) return null;
    const [id, exp, sig] = decodeURIComponent(m[1]).split('.');
    if (!id || !exp || !sig || Number(exp) < Date.now()) return null;
    const expect = sign(`${id}.${exp}`);
    if (sig.length !== expect.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expect))) return null;
    return userById(id) || null;
  };
  const cookieOpts = req => `Path=/; HttpOnly; SameSite=Lax; Max-Age=${30 * 86400}${req.secure ? '; Secure' : ''}`;
  // Anti force brute : 8 échecs en 15 min par adresse IP ou par identifiant => blocage 15 min
  const fails = new Map();
  const isBlocked = k => { const f = fails.get(k); return f && f.n >= 8 && Date.now() - f.t < 15 * 60000; };
  const addFail = k => { const f = fails.get(k); if (!f || Date.now() - f.t > 15 * 60000) fails.set(k, { n: 1, t: Date.now() }); else f.n++; };
  const blocked = (ip, user) => isBlocked('ip:' + ip) || (user ? isBlocked('u:' + slug(user)) : false);
  const fail = (ip, user) => { addFail('ip:' + ip); if (user) addFail('u:' + slug(user)); };
  // Comparaison à temps constant (ne révèle pas, par la durée, combien de caractères sont justes)
  const samePassword = (given, expected) => {
    const a = crypto.createHash('sha256').update(String(given)).digest();
    const b = crypto.createHash('sha256').update(String(expected)).digest();
    return expected !== '' && crypto.timingSafeEqual(a, b);
  };

  const open = users.every(u => !u.password);
  app.use('/brand', express.static(path.join(__dirname, 'public', 'brand')));
  app.get('/login', (req, res) => res.sendFile(path.join(__dirname, 'public', 'login.html')));
  app.post('/login', express.urlencoded({ extended: false }), (req, res) => {
    const ip = req.ip;
    const name = String(req.body.user || '');
    if (blocked(ip, name)) return res.redirect('/login?e=bloque');
    const u = userById(name);
    if (!u || !u.password || !samePassword(req.body.password || '', u.password)) { fail(ip, name); return res.redirect('/login?e=1&u=' + encodeURIComponent(name)); }
    fails.delete('ip:' + ip); fails.delete('u:' + slug(name));
    res.set('Set-Cookie', `dsess=${encodeURIComponent(makeCookie(u))}; ${cookieOpts(req)}`);
    res.redirect('/');
  });
  app.get('/logout', (req, res) => { res.set('Set-Cookie', `dsess=; Path=/; HttpOnly; Max-Age=0`); res.redirect('/login'); });

  app.use((req, res, next) => {
    if (open) { req.user = users[0]; return next(); }
    const cu = readCookie(req);
    if (cu) { req.user = cu; return next(); }
    // Accès programmatique (tests, outils) : identifiant/mot de passe en en-tête, sans fenêtre Chrome
    const [, b64] = (req.headers.authorization || '').split(' ');
    if (b64) {
      const raw = Buffer.from(b64, 'base64').toString();
      const i = raw.indexOf(':');
      const name = raw.slice(0, i);
      if (blocked(req.ip, name)) return res.status(429).json({ error: 'Trop de tentatives, réessaie dans 15 minutes' });
      const u = userById(name);
      if (u && u.password && samePassword(raw.slice(i + 1), u.password)) { req.user = u; return next(); }
      fail(req.ip, name);
    }
    if (req.path.startsWith('/api/')) return res.status(401).json({ error: 'Session expirée, reconnecte-toi' });
    res.redirect('/login');
  });

  app.use(express.static(path.join(__dirname, 'public')));
  app.get('/vendor/twilio.min.js', (req, res) => res.sendFile(path.join(__dirname, 'node_modules/@twilio/voice-sdk/dist/twilio.min.js')));
  app.use('/api', express.json({ limit: '1mb' }));

  app.get('/api/events', (req, res) => {
    res.set({ 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
    res.flushHeaders();
    clients.add(res);
    res.write(`event: state\ndata: ${JSON.stringify(engine.snapshot())}\n\n`);
    req.on('close', () => clients.delete(res));
  });

  app.get('/api/token', (req, res) => {
    const { AccessToken } = twilio.jwt;
    const token = new AccessToken(config.accountSid, config.apiKeySid, config.apiKeySecret, { identity: req.user.id, ttl: 4 * 3600 });
    token.addGrant(new AccessToken.VoiceGrant({ outgoingApplicationSid: config.appSid, incomingAllow: false }));
    res.json({ token: token.toJwt() });
  });

  app.get('/api/me', (req, res) => res.json({ name: req.user.name, id: req.user.id, callerId: req.user.callerId, users: users.map(u => u.name) }));

  // Les commandes d'appel ne sont acceptées que de la personne en session
  const owner = (req, res, next) => {
    if (engine.session.user && engine.session.user !== req.user.name) return res.status(409).json({ error: `Non, ${engine.session.user} est en appel en ce moment.` });
    next();
  };
  app.post('/api/agent', (req, res) => res.json(engine.setAgentReady(!!req.body.ready, req.user)));
  app.post('/api/start', owner, (req, res) => res.json(engine.start()));
  app.post('/api/pause', owner, (req, res) => res.json(engine.pause()));
  app.post('/api/stop', owner, (req, res) => res.json(engine.stopNow()));
  app.post('/api/confirm', owner, (req, res) => res.json(engine.confirmHuman(!!(req.body && req.body.manual))));
  app.post('/api/voicemail', owner, (req, res) => res.json(engine.markVoicemail()));
  app.post('/api/hangup', owner, (req, res) => res.json(engine.hangupProspect()));
  app.post('/api/disposition', (req, res) => res.json(engine.setDisposition(req.body.contactId, req.body.disposition, req.body.notes, req.body.rdvAt, req.user.name)));
  app.post('/api/notes', (req, res) => {
    const c = store.get(req.body.contactId);
    if (c) { c.notes = String(req.body.notes || '').slice(0, 2000); store.save(); }
    res.json({ ok: !!c });
  });
  app.post('/api/settings', (req, res) => { const s = store.updateSettings(req.body || {}); engine.emit(); res.json(s); });

  // Fichiers de leads
  app.get('/api/lists', (req, res) => res.json(store.listsWithCounts()));
  // Tout le monde peut importer à tout moment, même pendant la session de quelqu'un d'autre
  app.post('/api/lists/import', express.text({ type: '*/*', limit: '30mb' }), (req, res) => {
    const inSession = !!(engine.session.user && engine.session.agentReady);
    const r = store.importCsv(req.body, req.query.name, inSession);
    if (r.listId) { const l = store.lists.find(x => x.id === r.listId); if (l) { l.importedBy = req.user.name; store.save(); } }
    engine.emit();
    res.json({ ...r, becameActive: r.listId === store.settings.activeListId });
  });
  // Changer le fichier APPELÉ : seulement la personne en session (ou si personne n'est en session)
  app.post('/api/lists/:id/select', owner, (req, res) => {
    if (engine.batch && !engine.batch.done) return res.status(409).json({ error: 'Mets en pause avant de changer de fichier' });
    const l = store.selectList(req.params.id); engine.emit(); res.json(l || { error: 'Fichier introuvable' });
  });
  app.post('/api/lists/:id/rename', (req, res) => { const l = store.renameList(req.params.id, req.body.name); engine.emit(); res.json(l || {}); });
  app.post('/api/lists/:id/delete', (req, res) => {
    if (Number(req.params.id) === store.settings.activeListId && engine.session.agentReady) return res.status(409).json({ error: `Impossible : ce fichier est en cours d'appel (${engine.session.user})` });
    store.deleteList(req.params.id); engine.emit(); res.json({ ok: true });
  });
  app.post('/api/lists/:id/requeue', (req, res) => { const n = store.requeue(req.params.id); engine.emit(); res.json({ requeued: n }); });

  // Contacts
  app.get('/api/contacts', (req, res) => res.json(store.query(req.query)));
  app.get('/api/contacts/:id', (req, res) => {
    const c = store.get(req.params.id);
    if (!c) return res.status(404).json({ error: 'Contact introuvable' });
    const l = store.lists.find(x => x.id === c.listId);
    res.json({ ...c, listName: l ? l.name : '', calls: store.history({ contactId: c.id, limit: 50 }) });
  });
  app.post('/api/contacts/:id/call', owner, (req, res) => res.json(engine.callContact(req.params.id)));
  app.post('/api/contacts/:id/edit', (req, res) => { const r = store.updateContact(req.params.id, req.body || {}); engine.emit(); res.json(r); });
  app.post('/api/contacts/:id/delete', (req, res) => { const ok = store.deleteContact(req.params.id); engine.emit(); res.json({ ok }); });

  // Historique, statistiques, agenda
  app.get('/api/history', (req, res) => res.json(store.history({ ...req.query, limit: Math.min(2000, Number(req.query.limit || 300)) })));
  app.get('/api/stats', (req, res) => res.json(store.stats(req.query)));
  app.get('/api/rdv', (req, res) => res.json({ items: store.rdvs(req.query), sansDate: store.rdvsSansDate() }));

  app.get('/api/export.csv', (req, res) => {
    const l = store.lists.find(x => x.id === Number(req.query.list || store.settings.activeListId));
    res.set('Content-Disposition', `attachment; filename="${(l ? l.name : 'contacts').replace(/[^\w\- ]/g, '')}-${new Date().toISOString().slice(0, 10)}.csv"`);
    res.type('text/csv').send('﻿' + store.exportCsv(req.query.list || store.settings.activeListId));
  });
  app.get('/api/sauvegarde.json', (req, res) => {
    store.saveNow();
    res.set('Content-Disposition', `attachment; filename="dialer-sauvegarde-${new Date().toISOString().slice(0, 10)}.json"`);
    res.json({ date: new Date().toISOString(), lists: store.lists, contacts: store.contacts, calls: store.calls, sessions: store.sessions, settings: store.settings });
  });
  app.get('/api/journal.csv', (req, res) => {
    res.set('Content-Disposition', 'attachment; filename="journal_appels.csv"');
    res.type('text/csv').send('﻿' + fs.readFileSync(store.f.log, 'utf8'));
  });

  return { app, engine, broadcast };
}

// Crée (une fois) la clé API et l'application TwiML nécessaires au casque navigateur,
// et met à jour l'adresse ngrok à chaque démarrage.
async function ensureTwilioResources(client, config) {
  const file = path.join(DATA_DIR, 'twilio.json');
  let saved = {};
  try { saved = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { /* premier lancement */ }
  if (saved.accountSid && saved.accountSid !== config.accountSid) saved = {};

  if (!saved.apiKeySid || !saved.apiKeySecret) {
    const key = await client.newKeys.create({ friendlyName: 'dialer-drone-eclat' });
    saved.apiKeySid = key.sid;
    saved.apiKeySecret = key.secret;
    console.log('✓ Clé API Twilio créée');
  }
  const voiceUrl = `${config.publicUrl}/twiml/agent`;
  let appOk = false;
  if (saved.appSid) {
    try {
      await client.applications(saved.appSid).update({ voiceUrl, voiceMethod: 'POST', statusCallback: `${config.publicUrl}/twilio/agent-status`, statusCallbackMethod: 'POST' });
      appOk = true;
    } catch { appOk = false; }
  }
  if (!appOk) {
    const a = await client.applications.create({ friendlyName: 'Dialer Drone Eclat', voiceUrl, voiceMethod: 'POST', statusCallback: `${config.publicUrl}/twilio/agent-status`, statusCallbackMethod: 'POST' });
    saved.appSid = a.sid;
    console.log('✓ Application TwiML créée');
  }
  saved.accountSid = config.accountSid;
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(file, JSON.stringify(saved, null, 2));
  return saved;
}

async function main() {
  const env = process.env;
  // Railway fournit l'adresse publique automatiquement
  if (!env.PUBLIC_URL && env.RAILWAY_PUBLIC_DOMAIN) env.PUBLIC_URL = 'https://' + env.RAILWAY_PUBLIC_DOMAIN;
  let users = parseUsers(env.USERS);
  if (!users.length && env.CALLER_ID) users = [{ name: env.AGENT_NAME || 'Moi', id: slug(env.AGENT_NAME || 'Moi'), callerId: env.CALLER_ID.trim(), password: env.APP_PASSWORD || '' }];
  const missing = ['TWILIO_ACCOUNT_SID', 'TWILIO_AUTH_TOKEN', 'PUBLIC_URL'].filter(k => !env[k] || /x{4}|colle_ton/.test(env[k]));
  if (!users.length) missing.push('USERS');
  if (missing.length) {
    console.error('\n✗ Configuration incomplète. À remplir :', missing.join(', '));
    console.error('  (fichier .env en local, ou variables Railway)\n');
    process.exit(1);
  }
  for (const u of users) {
    if (!u.name || !/^\+33[1-79]\d{8}$/.test(u.callerId)) {
      console.error(`\n✗ Utilisateur « ${u.name} » : numéro invalide « ${u.callerId} ». Format attendu : Prénom:+33757123456:motdepasse\n`);
      process.exit(1);
    }
    // Sans mot de passe, n'importe qui pourrait lancer des appels facturés et exporter les contacts.
    if (!u.password && env.DIALER_ALLOW_OPEN !== '1') {
      console.error(`\n✗ ${u.name} n'a pas de mot de passe. Format attendu : Prénom:+33757123456:motdepasse (DIALER_ALLOW_OPEN=1 uniquement pour un essai local)\n`);
      process.exit(1);
    }
    if (!u.password) console.warn(`⚠ ${u.name} n'a pas de mot de passe (DIALER_ALLOW_OPEN=1)`);
  }
  const config = {
    accountSid: env.TWILIO_ACCOUNT_SID.trim(),
    authToken: env.TWILIO_AUTH_TOKEN.trim(),
    callerId: users[0].callerId,
    users,
    publicUrl: env.PUBLIC_URL.trim().replace(/\/+$/, ''),
    password: env.APP_PASSWORD || '',
    validate: env.VALIDATE_TWILIO !== '0',
    port: Number(env.PORT || 3000),
  };
  const clientUs = twilio(config.accountSid, config.authToken);

  try {
    Object.assign(config, await ensureTwilioResources(clientUs, config));
  } catch (err) {
    console.error('\n✗ Impossible de configurer Twilio :', err.message);
    console.error('  Vérifie TWILIO_ACCOUNT_SID et TWILIO_AUTH_TOKEN dans .env\n');
    process.exit(1);
  }

  // Vérifie que chaque numéro est bien vérifié dans Twilio
  for (const u of users) {
    try {
      const ids = await clientUs.outgoingCallerIds.list({ phoneNumber: u.callerId, limit: 1 });
      if (!ids.length) console.warn(`⚠ ${u.name} : ${u.callerId} n'est pas dans les "Verified Caller IDs" de Twilio, ses appels vont échouer.`);
      else console.log(`✓ ${u.name} : ${u.callerId} vérifié`);
    } catch { /* non bloquant */ }
  }

  const store = new Store(DATA_DIR);
  const { app, engine } = createApp({ client: clientUs, config, store });
  const server = app.listen(config.port, () => {
    console.log(`\n✓ Dialer prêt (port ${config.port}) — adresse : ${config.publicUrl}`);
    console.log(`  Comptes : ${users.map(u => u.name).join(', ')}`);
  });
  const bye = () => { engine.stopNow(); store.saveNow(); engine.shutdown(); server.close(() => process.exit(0)); setTimeout(() => process.exit(0), 1500); };
  process.on('SIGINT', bye);
  process.on('SIGTERM', bye);
}

if (require.main === module) main();

module.exports = { createApp };
