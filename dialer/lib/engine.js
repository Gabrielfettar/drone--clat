'use strict';
// Moteur du dialer parallèle.
// Principe : un lot = N appels lancés en même temps. Le premier qui décroche
// "comme un humain" (après minRing secondes de sonnerie) est connecté à l'agent
// dans une conférence Twilio. Les autres continuent de sonner jusqu'à ce que
// l'agent confirme un humain (il parle, ou touche Espace) ; ils sont alors annulés
// et remis dans la file. Si l'agent marque "Répondeur", l'appel est coupé et le
// prochain qui décroche lui est passé.

const { DISPOSITIONS } = require('./store');
const crmLink = require('./crm-link');
const TERMINAL = new Set(['completed', 'busy', 'failed', 'no-answer', 'canceled']);

class Engine {
  constructor({ client, store, config, broadcast, log = console, now = () => Date.now() }) {
    this.client = client;
    this.store = store;
    this.config = config;
    this.broadcast = broadcast || (() => {});
    this.log = log;
    this.now = now;
    this.session = { agentReady: false, running: false, room: null, startedAt: null, user: null, callerId: null, agentSid: null };
    this.batch = null;
    this.batchSeq = 0;
    this.pendingDisposition = null; // contactId à qualifier avant le lot suivant
    this.stats = this._emptyStats();
    this.timers = new Set();
  }

  _emptyStats() {
    return { messageriesAuto: 0, lots: 0, composes: 0, sonnes: 0, decroches: 0, connectes: 0, humains: 0, messageries: 0, machinesRapides: 0, abandonnes: 0, pasDeReponse: 0, erreurs: 0, minutesFacturees: 0, agentMinutes: 0 };
  }

  _timer(fn, ms) {
    const t = setTimeout(() => { this.timers.delete(t); fn(); }, ms);
    this.timers.add(t);
    return t;
  }

  get settings() { return this.store.settings; }

  // ---------- Session agent ----------
  roomName() {
    if (!this.session.room) this.session.room = 'salle-' + this.now();
    return this.session.room;
  }

  // Le casque d'une personne se connecte (webhook Twilio). Refusé si quelqu'un d'autre est en session.
  claimAgent(user, callSid) {
    const s = this.session;
    if (s.user && s.user !== user.name && s.agentReady) return { ok: false, user: s.user };
    if (s.user !== user.name) { s.room = null; }
    s.user = user.name;
    s.callerId = user.callerId;
    s.agentSid = callSid || null;
    this.emit();
    return { ok: true };
  }

  // Le casque s'est coupé côté Twilio (navigateur fermé…) : on libère.
  releaseAgent(callSid) {
    if (this.session.agentSid && callSid && this.session.agentSid !== callSid) return;
    if (this.session.user) this.setAgentReady(false, { name: this.session.user });
  }

  setAgentReady(ready, user) {
    const s = this.session;
    if (user && s.user && s.user !== user.name && s.agentReady) return { ok: false, error: `Non, ${s.user} est en appel en ce moment.` };
    if (ready) {
      if (user) { s.user = user.name; s.callerId = s.callerId && s.user === user.name ? s.callerId : user.callerId; }
      s.agentReady = true;
      s.startedAt = s.startedAt || this.now();
    } else {
      if (user && s.user && s.user !== user.name) return { ok: false };
      if (s.startedAt) {
        this.stats.agentMinutes += (this.now() - s.startedAt) / 60000;
        this.store.recordSession(s.startedAt, this.now(), s.user);
      }
      s.agentReady = false;
      s.startedAt = null;
      s.running = false;
      s.room = null;
      s.user = null;
      s.callerId = null;
      s.agentSid = null;
      this.cancelRinging('agent_deconnecte');
    }
    this.emit();
    return { ok: true };
  }

  start() {
    if (!this.session.agentReady) return { error: 'Connecte d\'abord ton casque' };
    this.session.running = true;
    this.emit();
    this.launchBatch();
    return { ok: true };
  }

  pause() {
    this.session.running = false;
    this.emit();
    return { ok: true };
  }

  stopNow() {
    this.session.running = false;
    this.cancelRinging('arret');
    this.emit();
    return { ok: true };
  }

  // ---------- Lots ----------
  async launchBatch() {
    if (!this.session.running || !this.session.agentReady) return;
    if (this.batch && !this.batch.done) return;
    if (this.pendingDisposition) return;
    const contacts = this.store.next(this.settings.lines);
    if (!contacts.length) {
      this.session.running = false;
      this.broadcast('info', { message: 'Plus aucun numéro à appeler dans ce fichier pour le moment (les non-joints seront rappelés après le délai réglé).' });
      this.emit();
      return;
    }
    return this._dial(contacts);
  }

  // Appel d'un seul contact, depuis le bouton téléphone de la liste
  callContact(id) {
    const c = this.store.get(id);
    if (!c) return { error: 'Contact introuvable' };
    if (!this.session.agentReady) return { error: 'Connecte d\'abord ton casque' };
    if (this.batch && !this.batch.done) return { error: 'Attends la fin des appels en cours' };
    if (this.pendingDisposition) return { error: 'Qualifie d\'abord l\'appel précédent' };
    this._dial([c]);
    return { ok: true };
  }

  async _dial(contacts) {
    const b = { user: this.session.user, id: ++this.batchSeq, lines: new Map(), winner: null, confirmed: false, done: false, createdAt: this.now() };
    this.batch = b;
    this.stats.lots++;
    for (const c of contacts) {
      c.status = 'en_cours';
      c.attempts++;
      c.updatedAt = new Date().toISOString();
      b.lines.set(c.id, { contactId: c.id, sid: null, status: 'lancement', createdAt: this.now(), ringingAt: null, answeredAt: null, endedAt: null, outcome: null, duration: null });
    }
    this.store.save();
    this.emit();

    const base = this.config.publicUrl;
    await Promise.all(contacts.map(async c => {
      const line = b.lines.get(c.id);
      const q = `b=${b.id}&c=${c.id}`;
      try {
        const call = await this.client.calls.create({
          to: c.phone,
          from: this.session.callerId || this.config.callerId,
          url: `${base}/twiml/prospect?${q}`,
          method: 'POST',
          statusCallback: `${base}/twilio/status?${q}`,
          statusCallbackMethod: 'POST',
          statusCallbackEvent: ['initiated', 'ringing', 'answered', 'completed'],
          timeout: Math.ceil(this.settings.maxRing + 10), // filet de sécurité ; la vraie coupure est gérée ici
          ...(this.settings.amd ? {
            machineDetection: 'Enable',
            asyncAmd: 'true',
            asyncAmdStatusCallback: `${base}/twilio/amd?${q}`,
            asyncAmdStatusCallbackMethod: 'POST',
            machineDetectionTimeout: 6,
            machineDetectionSpeechThreshold: this.settings.amdSpeechMs,
            machineDetectionSpeechEndThreshold: 1000,
            machineDetectionSilenceTimeout: 4000,
          } : {}),
        });
        line.sid = line.sid || call.sid;
        if (line.status === 'lancement') line.status = 'compose';
        this.stats.composes++;
        // Si ça ne sonne jamais (réseau lent, numéro mort), on coupe quand même
        this._timer(() => {
          if (!line.ringingAt && !line.answeredAt && !TERMINAL.has(line.status)) this._cancelLine(line, 'pas_de_sonnerie');
        }, (this.settings.maxRing + 12) * 1000);
      } catch (err) {
        this.stats.erreurs++;
        line.status = 'failed';
        line.outcome = 'erreur';
        line.error = err && err.message ? err.message : String(err);
        this.log.error(`[lot ${b.id}] échec création appel ${c.phone} :`, line.error);
        this.broadcast('info', { message: `Erreur Twilio sur ${c.phone} : ${line.error}` });
        this._finalizeLine(b, line, 'failed');
      }
      this.emit();
    }));
  }

  _line(batchId, contactId) {
    const b = this.batch && this.batch.id === Number(batchId) ? this.batch : null;
    if (!b) return {};
    return { b, line: b.lines.get(Number(contactId)) };
  }

  // Webhook : Twilio demande quoi faire quand le prospect décroche.
  // Retourne { action: 'hangup' } ou { action: 'join', room }
  onAnswer({ batchId, contactId, callSid }) {
    const { b, line } = this._line(batchId, contactId);
    if (!b || !line) return { action: 'hangup', reason: 'lot_inconnu' };
    const t = this.now();
    line.sid = line.sid || callSid;
    line.answeredAt = t;
    line.status = 'in-progress';
    this.stats.decroches++;
    const ringDelay = line.ringingAt ? (t - line.ringingAt) / 1000 : null;
    line.ringDelay = ringDelay;

    // 1) Décroché trop vite => machine (mode avion, éteint, refus immédiat, annonce opérateur)
    const tooFast = ringDelay === null
      ? (t - line.createdAt) / 1000 < 4 + this.settings.minRing   // jamais vu sonner : très probablement messagerie directe
      : ringDelay < this.settings.minRing;
    if (tooFast) {
      line.outcome = 'machine_rapide';
      this.stats.machinesRapides++;
      this.emit();
      return { action: 'hangup', reason: 'machine_rapide' };
    }
    // 2) Session arrêtée ou agent déjà en ligne avec quelqu'un => on ne peut pas le prendre
    if (b.done || !this.session.agentReady || b.winner) {
      line.outcome = 'abandonne';
      this.stats.abandonnes++;
      this.emit();
      return { action: 'hangup', reason: 'agent_occupe' };
    }
    // 3) Gagnant : connecté immédiatement à l'agent
    b.winner = contactId * 1;
    b.confirmed = false;
    b.manualConfirm = false;
    line.outcome = 'connecte';
    this.stats.connectes++;
    const c = this.store.get(contactId);
    this.broadcast('connected', { contact: c, ringDelay });
    this.emit();
    return { action: 'join', room: this.roomName() };
  }

  // Webhook : changement de statut d'un appel
  onStatus({ batchId, contactId, callSid, callStatus, callDuration }) {
    const { b, line } = this._line(batchId, contactId);
    if (!b || !line) return;
    line.sid = line.sid || callSid;
    if (callStatus === 'ringing') {
      if (!line.ringingAt) {
        line.ringingAt = this.now();
        line.status = 'ringing';
        this.stats.sonnes++;
        this._timer(() => {
          if (!line.answeredAt && !TERMINAL.has(line.status)) this._cancelLine(line, 'pas_de_reponse');
        }, this.settings.maxRing * 1000);
      }
    } else if (callStatus === 'in-progress') {
      line.status = 'in-progress';
    } else if (TERMINAL.has(callStatus)) {
      line.duration = callDuration !== undefined ? Number(callDuration) : null;
      this._finalizeLine(b, line, callStatus);
    } else if (callStatus === 'initiated' || callStatus === 'queued') {
      if (line.status === 'lancement') line.status = 'compose';
    }
    this.emit();
  }

  // Webhook : verdict de la détection de répondeur (en arrière-plan, l'appel est déjà connecté)
  onAmd({ batchId, contactId, callSid, answeredBy }) {
    const { b, line } = this._line(batchId, contactId);
    if (!b || !line) return;
    line.sid = line.sid || callSid;
    line.amd = answeredBy;
    const isWinner = b.winner === line.contactId;
    if ((answeredBy === 'machine_start' || answeredBy === 'fax') && isWinner && !b.manualConfirm) {
      // Messagerie détectée : on coupe, le prochain qui décroche t'est passé
      line.outcome = 'messagerie';
      this.stats.messageriesAuto++;
      this.stats.connectes = Math.max(0, this.stats.connectes - 1);
      b.winner = null;
      b.confirmed = false;
      this._cancelLine(line, 'messagerie');
      this.broadcast('amd', { contactId: line.contactId, verdict: answeredBy });
    } else if (answeredBy === 'human' && isWinner && !b.confirmed) {
      this.confirmHuman();
    }
    this.emit();
  }

  async _cancelLine(line, reason) {
    if (!line.sid || TERMINAL.has(line.status)) return;
    if (!line.outcome) line.outcome = reason;
    try {
      const status = line.answeredAt ? 'completed' : 'canceled';
      await this.client.calls(line.sid).update({ status });
    } catch (err) {
      // "canceled" échoue si l'appel vient de décrocher : on termine alors l'appel
      try { await this.client.calls(line.sid).update({ status: 'completed' }); } catch { /* déjà terminé */ }
    }
  }

  _finalizeLine(b, line, twilioStatus) {
    if (line.endedAt) return;
    line.endedAt = this.now();
    line.status = twilioStatus;
    if (!line.outcome) {
      line.outcome = twilioStatus === 'busy' ? 'occupe'
        : twilioStatus === 'failed' ? 'echec'
        : twilioStatus === 'completed' ? 'termine'
        : 'pas_de_reponse';
    }
    if (line.outcome === 'pas_de_reponse' || line.outcome === 'occupe' || line.outcome === 'pas_de_sonnerie') this.stats.pasDeReponse++;
    if (line.duration && line.duration > 0) this.stats.minutesFacturees += Math.ceil(line.duration / 60);

    const c = this.store.get(line.contactId);
    if (c) {
      c.lastOutcome = line.outcome;
      c.lastCallSid = line.sid || c.lastCallSid || null;
      c.updatedAt = new Date().toISOString();
      if (line.outcome !== 'annule') c.lastCallAt = c.updatedAt;
      if (line.outcome === 'annule') {
        // Annulé parce qu'un humain a été trouvé sur une autre ligne : pas une vraie tentative
        c.status = 'nouveau';
        c.attempts = Math.max(0, c.attempts - 1);
      } else if (line.outcome === 'connecte') {
        c.status = 'joint';
      } else if (line.outcome === 'echec' || line.outcome === 'erreur') {
        c.status = 'invalide';
      } else {
        c.status = c.attempts >= this.settings.maxAttempts ? 'abandonne' : 'non_joint';
      }
      this.store.save();
      if (line.outcome !== 'annule') {
        this.store.recordCall({
          batch: b.id, user: b.user || '', listId: c.listId, contactId: c.id, name: c.name, company: c.company, phone: c.phone,
          twilioStatus, outcome: line.outcome, amd: line.amd || '',
          ringDelay: line.ringDelay !== undefined && line.ringDelay !== null ? Math.round(line.ringDelay * 10) / 10 : null,
          duration: line.duration, sid: line.sid,
        });
        if (c.crmLeadId && line.sid) {
          crmLink.send('call.completed', {
            callSid: line.sid, crmLeadId: c.crmLeadId, outcome: line.outcome, amd: line.amd || '',
            duration: line.duration || 0, dialerUser: b.user || '',
          }).catch(() => {});
        }
      }
    }

    if (b.winner === line.contactId) {
      const wasHuman = line.outcome === 'connecte';
      b.winner = null;
      if (wasHuman && c) {
        if (b.confirmed) this.stats.humains++;
        if (!c.disposition) this.pendingDisposition = c.id;
        this.broadcast('ended', { contactId: c.id, needDisposition: !c.disposition });
      }
      b.confirmed = false;
    }
    this._checkBatchDone(b);
  }

  _checkBatchDone(b) {
    if (b.done) return;
    for (const l of b.lines.values()) if (!TERMINAL.has(l.status)) return;
    b.done = true;
    this.emit();
    if (this.session.running && !this.pendingDisposition) this._timer(() => this.launchBatch(), 250);
  }

  // ---------- Actions agent ----------
  // L'agent parle (détecté par le micro) ou appuie sur Espace : c'est un humain.
  confirmHuman(manual) {
    const b = this.batch;
    if (b && manual) b.manualConfirm = true;
    if (!b || !b.winner || b.confirmed) return { ok: false };
    b.confirmed = true;
    for (const l of b.lines.values()) {
      if (l.contactId !== b.winner && !TERMINAL.has(l.status)) {
        l.outcome = l.outcome || 'annule';
        this._cancelLine(l, 'annule');
      }
    }
    this.emit();
    return { ok: true };
  }

  // L'agent entend une messagerie : on coupe et on attend le prochain décroché.
  markVoicemail() {
    const b = this.batch;
    if (!b || !b.winner) return { ok: false };
    const line = b.lines.get(b.winner);
    line.outcome = 'messagerie';
    this.stats.messageries++;
    this.stats.connectes = Math.max(0, this.stats.connectes - 1);
    b.winner = null;
    b.confirmed = false;
    this._cancelLine(line, 'messagerie');
    this.emit();
    return { ok: true };
  }

  hangupProspect() {
    const b = this.batch;
    if (!b || !b.winner) return { ok: false };
    const line = b.lines.get(b.winner);
    if (!b.confirmed) this.confirmHuman();
    this._cancelLine(line, 'connecte');
    return { ok: true };
  }

  setDisposition(contactId, disposition, notes, rdvAt, by) {
    const c = this.store.get(contactId);
    if (!c) return { ok: false, error: 'Contact introuvable' };
    const d = String(disposition || '');
    if (d && !DISPOSITIONS.includes(d)) return { ok: false, error: 'Résultat inconnu' };
    c.disposition = d;
    c.dispositionAt = d ? new Date().toISOString() : null;
    c.dispositionBy = d ? (by || this.session.user || '') : '';
    if (notes !== undefined) c.notes = String(notes).slice(0, 2000);
    if (rdvAt !== undefined) c.rdvAt = rdvAt && !isNaN(Date.parse(rdvAt)) ? new Date(rdvAt).toISOString() : null;
    if (d !== 'rdv' && rdvAt === undefined) c.rdvAt = null;
    c.updatedAt = new Date().toISOString();
    if (d === 'mauvais_contact') c.status = 'invalide';
    else if (d === 'rdv' || d === 'a_suivre' || d === 'pas_interesse') { if (c.status !== 'en_cours') c.status = 'joint'; }
    else if (d === 'pas_de_reponse' && c.status === 'joint') c.status = 'non_joint';
    this.store.save();
    if (c.crmLeadId && d) {
      crmLink.send('call.qualified', {
        callSid: c.lastCallSid || `contact-${c.id}-${Date.now()}`, crmLeadId: c.crmLeadId, disposition: d,
        notes: c.notes || '', rdvAt: c.rdvAt || null, dialerUser: c.dispositionBy || '',
      }).catch(() => {});
    }
    if (this.pendingDisposition === c.id) {
      this.pendingDisposition = null;
      if (this.session.running && (!this.batch || this.batch.done)) this._timer(() => this.launchBatch(), 250);
      else if (this.batch && !this.batch.done) this._checkBatchDone(this.batch);
    }
    this.emit();
    return { ok: true };
  }

  cancelRinging(reason) {
    const b = this.batch;
    if (!b) return;
    for (const l of b.lines.values()) {
      if (l.contactId !== b.winner && !TERMINAL.has(l.status)) this._cancelLine(l, l.outcome || 'annule');
    }
  }

  // ---------- État pour l'interface ----------
  snapshot() {
    const b = this.batch;
    const lines = b ? [...b.lines.values()].map(l => {
      const c = this.store.get(l.contactId) || {};
      return {
        contactId: l.contactId, name: c.name, company: c.company, phone: c.phone,
        status: l.status, outcome: l.outcome,
        ringingFor: l.ringingAt && !l.answeredAt && !l.endedAt ? (this.now() - l.ringingAt) / 1000 : null,
        ringDelay: l.ringDelay ?? null,
        winner: b.winner === l.contactId,
      };
    }) : [];
    const agentMin = this.stats.agentMinutes + (this.session.startedAt ? (this.now() - this.session.startedAt) / 60000 : 0);
    const cost = this.stats.minutesFacturees * this.settings.costPerMin + agentMin * 0.0058; // SDK 0,004 + conférence 0,0018
    return {
      session: { ...this.session },
      batch: b ? { id: b.id, done: b.done, winner: b.winner, confirmed: b.confirmed, lines } : null,
      winnerContact: b && b.winner ? this.store.get(b.winner) : null,
      pendingDisposition: this.pendingDisposition ? this.store.get(this.pendingDisposition) : null,
      stats: { ...this.stats, agentMinutes: agentMin, coutEstimeUSD: Math.round(cost * 100) / 100 },
      counts: this.store.counts(),
      lists: this.store.listsWithCounts(),
      today: this._todayTotals(),
      settings: this.settings,
      callerId: this.config.callerId,
    };
  }

  _todayTotals() {
    const d = new Date(this.now());
    d.setHours(0, 0, 0, 0);
    const t = this.store.stats({ from: d.toISOString(), to: new Date(this.now() + 1000).toISOString() }).totals;
    // Ajoute la session en cours (pas encore enregistrée)
    if (this.session.startedAt) t.tempsProspectionSec += (this.now() - Math.max(this.session.startedAt, d.getTime())) / 1000;
    t.appelsParHeure = t.tempsProspectionSec > 60 ? Math.round(t.appels / (t.tempsProspectionSec / 3600)) : 0;
    return t;
  }

  emit() {
    this.broadcast('state', this.snapshot());
  }

  shutdown() {
    for (const t of this.timers) clearTimeout(t);
    this.timers.clear();
  }
}

module.exports = { Engine, TERMINAL };
