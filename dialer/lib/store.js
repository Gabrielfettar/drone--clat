'use strict';
const fs = require('fs');
const path = require('path');
const { parseCsv, toCsv } = require('./csv');
const { normalizeFrPhone, displayFr } = require('./phone');
const { detectColumns, buildName } = require('./columns');

const DEFAULT_SETTINGS = {
  lines: 3,             // appels simultanés
  minRing: 2.5,         // décroché avant X s de sonnerie => machine (mode avion, refus...)
  maxRing: 15,          // raccroche si personne n'a décroché après X s de sonnerie
  maxAttempts: 3,       // tentatives max par contact
  retryAfterMin: 120,   // délai minimum avant de rappeler un non-joint (minutes)
  micThreshold: 0.05,   // sensibilité de détection de ta voix (0-1)
  costPerMin: 0.0404,   // $/min vers mobiles FR avec numéro EEE (estimation)
  smartSequence: true,  // jamais appelés d'abord, puis rappels équitables ; sinon ordre de la liste
  liveScreen: true,     // affiche les cartes des appels en cours
  amd: true,            // détection de répondeur Twilio en arrière-plan (coupe auto les messageries)
  amdSpeechMs: 2000,    // parole continue au-delà de X ms => machine (1000-6000)
  activeListId: null,
};

// Qualifications (résultat d'appel choisi par l'agent)
const DISPOSITIONS = ['rdv', 'a_suivre', 'pas_interesse', 'pas_de_reponse', 'mauvais_contact'];

const PHONE_HEADERS = ['telephone', 'tel', 'phone', 'mobile', 'portable', 'numero', 'num', 'gsm', 'tel portable', 'telephone portable', 'phone number', 'telephone crm meme dirigeant'];
const NAME_HEADERS = ['nom', 'name', 'contact', 'dirigeant', 'nom complet', 'full name', 'prenom nom'];
const FIRST_HEADERS = ['prenom', 'first name', 'firstname'];
const COMPANY_HEADERS = ['entreprise', 'societe', 'company', 'raison sociale', 'organisation', 'denomination', 'nom commercial'];

const clean = h => String(h || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z ]/g, ' ').replace(/\s+/g, ' ').trim();
const nowIso = () => new Date().toISOString();

class Store {
  constructor(dir) {
    this.dir = dir;
    fs.mkdirSync(dir, { recursive: true });
    this.f = {
      contacts: path.join(dir, 'contacts.json'),
      lists: path.join(dir, 'fichiers.json'),
      calls: path.join(dir, 'appels.json'),
      sessions: path.join(dir, 'sessions.json'),
      settings: path.join(dir, 'reglages.json'),
      log: path.join(dir, 'journal_appels.csv'),
    };
    this.contacts = this._read(this.f.contacts, []);
    this.lists = this._read(this.f.lists, []);
    this.calls = this._read(this.f.calls, []);
    this.sessions = this._read(this.f.sessions, []);
    this.settings = { ...DEFAULT_SETTINGS, ...this._read(this.f.settings, {}) };

    // Migration V1 : contacts sans fichier => fichier "Liste importée"
    if (this.contacts.some(c => !c.listId)) {
      const l = this._newList('Liste importée');
      for (const c of this.contacts) if (!c.listId) c.listId = l.id;
    }
    this.byId = new Map(this.contacts.map(c => [c.id, c]));
    this.seq = this.contacts.reduce((m, c) => Math.max(m, c.id), 0);
    this.callSeq = this.calls.reduce((m, c) => Math.max(m, c.id || 0), 0);
    for (const c of this.contacts) if (c.status === 'en_cours') c.status = c.attempts > 0 ? 'non_joint' : 'nouveau';
    if (!this.lists.find(l => l.id === this.settings.activeListId)) this.settings.activeListId = this.lists.length ? this.lists[this.lists.length - 1].id : null;
    this._saveTimer = null;
    if (!fs.existsSync(this.f.log)) {
      fs.writeFileSync(this.f.log, toCsv([['date', 'fichier', 'lot', 'contact_id', 'nom', 'entreprise', 'numero', 'appelant', 'statut_twilio', 'issue', 'delai_sonnerie_s', 'duree_s', 'detection', 'call_sid']]));
    }
  }

  _read(file, fallback) {
    try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return fallback; }
  }

  save() {
    clearTimeout(this._saveTimer);
    this._saveTimer = setTimeout(() => this.saveNow(), 300);
  }

  saveNow() {
    clearTimeout(this._saveTimer);
    fs.writeFileSync(this.f.contacts, JSON.stringify(this.contacts));
    fs.writeFileSync(this.f.lists, JSON.stringify(this.lists));
    fs.writeFileSync(this.f.calls, JSON.stringify(this.calls.slice(-50000)));
    fs.writeFileSync(this.f.sessions, JSON.stringify(this.sessions.slice(-5000)));
    fs.writeFileSync(this.f.settings, JSON.stringify(this.settings, null, 2));
  }

  updateSettings(patch) {
    const s = this.settings;
    const num = (v, min, max) => Math.min(max, Math.max(min, Number(v)));
    if (patch.lines !== undefined) s.lines = Math.round(num(patch.lines, 1, 5));
    if (patch.minRing !== undefined) s.minRing = num(patch.minRing, 0, 10);
    if (patch.maxRing !== undefined) s.maxRing = num(patch.maxRing, 5, 60);
    if (patch.maxAttempts !== undefined) s.maxAttempts = Math.round(num(patch.maxAttempts, 1, 10));
    if (patch.retryAfterMin !== undefined) s.retryAfterMin = Math.round(num(patch.retryAfterMin, 0, 10080));
    if (patch.micThreshold !== undefined) s.micThreshold = num(patch.micThreshold, 0.005, 0.5);
    if (patch.costPerMin !== undefined) s.costPerMin = num(patch.costPerMin, 0, 1);
    if (patch.smartSequence !== undefined) s.smartSequence = !!patch.smartSequence;
    if (patch.liveScreen !== undefined) s.liveScreen = !!patch.liveScreen;
    if (patch.amd !== undefined) s.amd = !!patch.amd;
    if (patch.amdSpeechMs !== undefined) s.amdSpeechMs = Math.round(num(patch.amdSpeechMs, 1000, 6000));
    this.saveNow();
    return s;
  }

  // ---------- Fichiers de leads ----------
  _newList(name) {
    const id = (this.lists.reduce((m, l) => Math.max(m, l.id), 0) || 0) + 1;
    const l = { id, name: String(name || 'Fichier ' + id).slice(0, 80), createdAt: nowIso() };
    this.lists.push(l);
    return l;
  }

  selectList(id) {
    const l = this.lists.find(x => x.id === Number(id));
    if (!l) return null;
    this.settings.activeListId = l.id;
    this.saveNow();
    return l;
  }

  renameList(id, name) {
    const l = this.lists.find(x => x.id === Number(id));
    if (l && name) { l.name = String(name).slice(0, 80); this.saveNow(); }
    return l;
  }

  deleteList(id) {
    id = Number(id);
    this.lists = this.lists.filter(l => l.id !== id);
    this.contacts = this.contacts.filter(c => c.listId !== id);
    this.byId = new Map(this.contacts.map(c => [c.id, c]));
    if (this.settings.activeListId === id) this.settings.activeListId = this.lists.length ? this.lists[this.lists.length - 1].id : null;
    this.saveNow();
  }

  listsWithCounts() {
    const counts = new Map();
    for (const c of this.contacts) {
      const o = counts.get(c.listId) || { total: 0, aAppeler: 0, rdv: 0 };
      o.total++;
      if (this._eligible(c, Date.now())) o.aAppeler++;
      if (c.disposition === 'rdv') o.rdv++;
      counts.set(c.listId, o);
    }
    return this.lists.map(l => ({ ...l, ...(counts.get(l.id) || { total: 0, aAppeler: 0, rdv: 0 }) }));
  }

  // keepActive : ne change pas le fichier en cours d'appel (quelqu'un est en session)
  importCsv(text, name, keepActive = false, mapping = null) {
    const rows = parseCsv(text);
    if (!rows.length) return { added: 0, invalid: 0, duplicates: 0, error: 'Fichier vide' };

    // La première ligne est-elle un en-tête ? Si elle contient un numéro valide, non.
    const hasHeader = !rows[0].some(v => normalizeFrPhone(v));
    const headers = hasHeader ? rows[0].map(h => String(h).trim()) : rows[0].map((_, i) => 'Colonne ' + (i + 1));
    const body = rows.slice(hasHeader ? 1 : 0);

    // Détection automatique du rôle de chaque colonne (en-tête + contenu réel)
    const map = mapping && mapping.phone !== undefined ? { ...detectColumns(headers, body), ...mapping } : detectColumns(headers, body);
    const phoneIdx = map.phone;
    if (phoneIdx < 0) return { added: 0, invalid: body.length, duplicates: 0, error: 'Aucune colonne de téléphone trouvée' };
    const compIdx = map.company;
    // colonnes déjà représentées par nom/société : inutile de les répéter dans les détails
    const used = new Set([phoneIdx, map.firstname, map.lastname, map.fullname, compIdx].filter(i => i >= 0));

    const list = this._newList(String(name || 'Import').replace(/\.(csv|txt)$/i, ''));
    const existing = new Set(this.contacts.filter(c => c.listId === list.id).map(c => c.phone));
    let added = 0, invalid = 0, duplicates = 0;
    for (const r of body) {
      const phone = normalizeFrPhone(r[phoneIdx]);
      if (!phone) { invalid++; continue; }
      if (existing.has(phone)) { duplicates++; continue; }
      existing.add(phone);
      const fields = {};
      headers.forEach((h, i) => { if (!used.has(i) && r[i] !== undefined && String(r[i]).trim() !== '') fields[h] = String(r[i]).trim(); });
      const name2 = buildName(r, map);
      const c = {
        id: ++this.seq, listId: list.id, phone, name: name2,
        company: compIdx >= 0 ? String(r[compIdx] || '').trim() : '',
        fields,
        status: 'nouveau',   // nouveau | en_cours | non_joint | joint | invalide | abandonne
        attempts: 0, lastOutcome: '', lastCallAt: null,
        disposition: '', notes: '', rdvAt: null,
        updatedAt: nowIso(),
      };
      this.contacts.push(c);
      this.byId.set(c.id, c);
      added++;
    }
    if (!added) this.lists = this.lists.filter(l => l.id !== list.id);
    else if (!keepActive || !this.settings.activeListId) this.settings.activeListId = list.id;
    this.saveNow();
    const col = i => (i >= 0 ? headers[i] : null);
    return {
      added, invalid, duplicates, columns: headers,
      phoneColumn: headers[phoneIdx],
      mapping: { phone: col(phoneIdx), firstname: col(map.firstname), lastname: col(map.lastname), fullname: col(map.fullname), company: col(compIdx), email: col(map.email), city: col(map.city), role: col(map.role) },
      listId: added ? list.id : null, listName: list.name,
    };
  }

  // Lot de leads envoyé par le CRM : chaque contact garde l'identifiant du lead CRM (crmLeadId)
  importCrmContacts(items, name) {
    const list = this._newList(String(name || 'CRM').slice(0, 80));
    const existing = new Set();
    let added = 0, invalid = 0, duplicates = 0;
    for (const it of Array.isArray(items) ? items : []) {
      const phone = normalizeFrPhone(it && it.phone);
      if (!phone || !it.crmLeadId) { invalid++; continue; }
      if (existing.has(phone)) { duplicates++; continue; }
      existing.add(phone);
      const c = {
        id: ++this.seq, listId: list.id, phone,
        name: String(it.name || '').slice(0, 120),
        company: String(it.company || '').slice(0, 120),
        crmLeadId: String(it.crmLeadId),
        fields: {},
        status: 'nouveau', attempts: 0, lastOutcome: '', lastCallAt: null, lastCallSid: null,
        disposition: '', notes: '', rdvAt: null, updatedAt: nowIso(),
      };
      this.contacts.push(c);
      this.byId.set(c.id, c);
      added++;
    }
    if (!added) this.lists = this.lists.filter(l => l.id !== list.id);
    else this.settings.activeListId = list.id;
    this.saveNow();
    return { added, invalid, duplicates, listId: added ? list.id : null, listName: list.name };
  }

  get(id) { return this.byId.get(Number(id)); }

  // Modifier nom, société, téléphone (et e-mail si présent)
  updateContact(id, patch = {}) {
    const c = this.get(id);
    if (!c) return { error: 'Contact introuvable' };
    if (patch.phone !== undefined && String(patch.phone).trim()) {
      const p = normalizeFrPhone(patch.phone);
      if (!p) return { error: 'Numéro invalide (format français attendu, ex. 06 12 34 56 78)' };
      if (p !== c.phone) {
        if (c.status === 'en_cours') return { error: 'Ce contact est en cours d\'appel, réessaie dans un instant' };
        if (this.contacts.some(x => x.id !== c.id && x.listId === c.listId && x.phone === p)) return { error: 'Ce numéro existe déjà dans ce fichier' };
        c.phone = p;
        if (c.status === 'invalide') { c.status = 'nouveau'; c.attempts = 0; }
      }
    }
    if (patch.name !== undefined) c.name = String(patch.name).trim().slice(0, 120);
    if (patch.company !== undefined) c.company = String(patch.company).trim().slice(0, 160);
    if (patch.email !== undefined) {
      const e = String(patch.email).trim().slice(0, 200);
      const key = Object.keys(c.fields || {}).find(k => /^e-?mail$|courriel/i.test(k)) || 'email';
      c.fields = c.fields || {};
      if (e) c.fields[key] = e; else delete c.fields[key];
    }
    c.updatedAt = new Date().toISOString();
    this.save();
    return { ok: true, contact: c };
  }

  deleteContact(id) {
    const c = this.get(id);
    if (!c || c.status === 'en_cours') return false;
    this.contacts = this.contacts.filter(x => x.id !== c.id);
    this.byId.delete(c.id);
    this.save();
    return true;
  }

  _eligible(c, now) {
    if (c.status === 'nouveau') return true;
    if (c.status !== 'non_joint') return false;
    if (c.attempts >= this.settings.maxAttempts) return false;
    if (c.disposition && c.disposition !== 'pas_de_reponse') return false;
    return !c.lastCallAt || now - Date.parse(c.lastCallAt) >= this.settings.retryAfterMin * 60000;
  }

  // Prochains contacts à appeler dans le fichier actif
  next(n) {
    const now = Date.now();
    const pool = this.contacts.filter(c => c.listId === this.settings.activeListId && this._eligible(c, now));
    if (this.settings.smartSequence) {
      pool.sort((a, b) => (a.attempts - b.attempts) || ((a.lastCallAt ? Date.parse(a.lastCallAt) : 0) - (b.lastCallAt ? Date.parse(b.lastCallAt) : 0)) || (a.id - b.id));
    }
    return pool.slice(0, n);
  }

  requeue(listId = this.settings.activeListId) {
    let n = 0;
    for (const c of this.contacts) {
      if (c.listId === Number(listId) && (c.status === 'non_joint' || c.status === 'abandonne') && !c.disposition) { c.status = 'nouveau'; c.attempts = 0; n++; }
    }
    this.saveNow();
    return n;
  }

  counts(listId = this.settings.activeListId) {
    const o = { total: 0 };
    for (const c of this.contacts) if (c.listId === listId) { o.total++; o[c.status] = (o[c.status] || 0) + 1; }
    return o;
  }

  // ---------- Recherche dans le fichier ----------
  query({ listId = this.settings.activeListId, q = '', outcome = '', disposition = '', sort = '', limit = 100, offset = 0 } = {}) {
    const needle = clean(q);
    let items = this.contacts.filter(c => c.listId === Number(listId));
    if (needle) items = items.filter(c => clean([c.name, c.company, c.phone, displayFr(c.phone), ...Object.values(c.fields || {})].join(' ')).includes(needle) || c.phone.includes(q.replace(/\s/g, '')));
    if (outcome === 'en_attente') items = items.filter(c => !c.lastOutcome);
    else if (outcome) items = items.filter(c => c.lastOutcome === outcome);
    if (disposition === 'non_renseigne') items = items.filter(c => !c.disposition);
    else if (disposition) items = items.filter(c => c.disposition === disposition);
    const time = c => (c.lastCallAt ? Date.parse(c.lastCallAt) : 0);
    if (sort === 'last_desc') items = [...items].sort((a, b) => time(b) - time(a));
    else if (sort === 'last_asc') items = [...items].sort((a, b) => time(a) - time(b));
    else if (sort === 'attempts_desc') items = [...items].sort((a, b) => b.attempts - a.attempts);
    else if (sort === 'attempts_asc') items = [...items].sort((a, b) => a.attempts - b.attempts);
    return { total: items.length, items: items.slice(Number(offset), Number(offset) + Math.min(500, Number(limit))) };
  }

  // ---------- Journal ----------
  recordCall(entry) {
    const rec = { id: ++this.callSeq, at: nowIso(), ...entry };
    this.calls.push(rec);
    const list = this.lists.find(l => l.id === entry.listId);
    fs.appendFileSync(this.f.log, toCsv([[
      rec.at, list ? list.name : '', entry.batch, entry.contactId, entry.name, entry.company, displayFr(entry.phone), entry.user || '',
      entry.twilioStatus, entry.outcome, entry.ringDelay ?? '', entry.duration ?? '', entry.amd || '', entry.sid || '',
    ]]));
    this.save();
    return rec;
  }

  recordSession(start, end, user) {
    if (end - start < 1000) return;
    this.sessions.push({ start: new Date(start).toISOString(), end: new Date(end).toISOString(), user: user || '' });
    this.save();
  }

  history({ from, to, listId, outcome, contactId, user, limit = 300 } = {}) {
    const f = from ? Date.parse(from) : 0;
    const t = to ? Date.parse(to) : Infinity;
    const out = [];
    for (let i = this.calls.length - 1; i >= 0 && out.length < limit; i--) {
      const c = this.calls[i];
      const at = Date.parse(c.at);
      if (at < f || at > t) continue;
      if (listId && c.listId !== Number(listId)) continue;
      if (outcome && c.outcome !== outcome) continue;
      if (contactId && c.contactId !== Number(contactId)) continue;
      if (user && c.user !== user) continue;
      const ct = this.get(c.contactId);
      out.push({ ...c, disposition: ct ? ct.disposition : '' });
    }
    return out.sort((a, b) => b.at.localeCompare(a.at));
  }

  // ---------- Statistiques ----------
  stats({ from, to, listId, user } = {}) {
    const f = from ? Date.parse(from) : 0;
    const t = to ? Date.parse(to) : Date.now();
    const okUser = u => !user || u === user;
    const calls = this.calls.filter(c => { const at = Date.parse(c.at); return at >= f && at <= t && (!listId || c.listId === Number(listId)) && okUser(c.user); });
    const dayKey = d => { const x = new Date(d); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };
    const perDay = new Map();
    const heat = Array.from({ length: 7 }, () => Array.from({ length: 24 }, () => ({ calls: 0, conv: 0 })));
    let connectes = 0, talkSec = 0, billedMin = 0;
    for (const c of calls) {
      const d = dayKey(c.at);
      const o = perDay.get(d) || { day: d, appels: 0, conversations: 0, rdv: 0 };
      o.appels++;
      const conv = c.outcome === 'connecte';
      if (conv) { o.conversations++; connectes++; talkSec += Number(c.duration || 0); }
      if (c.duration > 0) billedMin += Math.ceil(c.duration / 60);
      perDay.set(d, o);
      const dt = new Date(c.at);
      const cell = heat[(dt.getDay() + 6) % 7][dt.getHours()];
      cell.calls++;
      if (conv) cell.conv++;
    }
    // RDV : contacts qualifiés "rdv" dont la qualification date de la période
    const rdvContacts = this.contacts.filter(c => c.disposition === 'rdv' && c.dispositionAt && Date.parse(c.dispositionAt) >= f && Date.parse(c.dispositionAt) <= t && (!listId || c.listId === Number(listId)) && okUser(c.dispositionBy));
    for (const c of rdvContacts) {
      const d = dayKey(c.dispositionAt);
      const o = perDay.get(d) || { day: d, appels: 0, conversations: 0, rdv: 0 };
      o.rdv++;
      perDay.set(d, o);
    }
    // Qualifications posées sur la période
    const results = { rdv: 0, a_suivre: 0, pas_interesse: 0, pas_de_reponse: 0, mauvais_contact: 0 };
    for (const c of this.contacts) {
      if (c.disposition && results[c.disposition] !== undefined && c.dispositionAt && Date.parse(c.dispositionAt) >= f && Date.parse(c.dispositionAt) <= t && (!listId || c.listId === Number(listId)) && okUser(c.dispositionBy)) results[c.disposition]++;
    }
    let prospectSec = 0;
    for (const s of this.sessions) {
      if (!okUser(s.user)) continue;
      const a = Math.max(f, Date.parse(s.start));
      const b = Math.min(t, Date.parse(s.end));
      if (b > a) prospectSec += (b - a) / 1000;
    }
    return {
      totals: {
        appels: calls.length, connectes, rdv: rdvContacts.length, tempsAppelSec: talkSec, tempsProspectionSec: prospectSec,
        appelsParHeure: prospectSec > 60 ? Math.round(calls.length / (prospectSec / 3600)) : 0,
        tauxConversation: calls.length ? connectes / calls.length : 0,
        minutesFacturees: billedMin, coutEstimeUSD: Math.round(billedMin * this.settings.costPerMin * 100) / 100,
      },
      perDay: [...perDay.values()].sort((a, b) => a.day.localeCompare(b.day)),
      results,
      heatmap: heat,
    };
  }

  // ---------- Agenda ----------
  rdvs({ from, to, user } = {}) {
    const f = from ? Date.parse(from) : -Infinity;
    const t = to ? Date.parse(to) : Infinity;
    return this.contacts
      .filter(c => c.disposition === 'rdv' && c.rdvAt && Date.parse(c.rdvAt) >= f && Date.parse(c.rdvAt) <= t && (!user || c.dispositionBy === user))
      .sort((a, b) => Date.parse(a.rdvAt) - Date.parse(b.rdvAt))
      .map(c => ({ ...c, listName: (this.lists.find(l => l.id === c.listId) || {}).name || '' }));
  }

  rdvsSansDate() {
    return this.contacts.filter(c => c.disposition === 'rdv' && !c.rdvAt);
  }

  exportCsv(listId = this.settings.activeListId) {
    const contacts = this.contacts.filter(c => !listId || c.listId === Number(listId));
    const extra = [...new Set(contacts.flatMap(c => Object.keys(c.fields || {})))];
    const rows = [['id', 'numero', 'nom', 'entreprise', 'statut', 'tentatives', 'dernier_appel', 'derniere_issue', 'qualification', 'qualifie_par', 'rdv', 'notes', ...extra]];
    for (const c of contacts) {
      rows.push([c.id, displayFr(c.phone), c.name, c.company, c.status, c.attempts, c.lastCallAt || '', c.lastOutcome, c.disposition, c.dispositionBy || '', c.rdvAt || '', c.notes, ...extra.map(k => (c.fields || {})[k] || '')]);
    }
    return toCsv(rows);
  }
}

module.exports = { Store, DEFAULT_SETTINGS, DISPOSITIONS };
