/* global Twilio */
'use strict';
// =====================================================================
//  Dialer Drone Éclat — interface
// =====================================================================

const $ = (s, root = document) => root.querySelector(s);
const $$ = (s, root = document) => [...root.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

async function api(url, opts = {}) {
  const r = await fetch(url, opts);
  if (r.status === 401) { location.href = '/login'; return { error: 'Session expirée' }; }
  const data = await r.json().catch(() => ({}));
  if (!r.ok && !data.error) data.error = 'Erreur ' + r.status;
  return data;
}
const post = (url, body) => api(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) });

function toast(msg, ms = 4500) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.remove('hidden');
  clearTimeout(t._t);
  t._t = setTimeout(() => t.classList.add('hidden'), ms);
}

const fmtPhone = p => (p && p.startsWith('+33') ? ('0' + p.slice(3)).replace(/(\d{2})(?=\d)/g, '$1 ') : p || '');
const MONTHS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
const DAYS = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];
const pad = n => String(n).padStart(2, '0');
function fmtWhen(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  return `${d.getDate()} ${MONTHS[d.getMonth()]} à ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
function fmtDur(sec) {
  sec = Math.round(sec || 0);
  if (sec < 60) return sec + 's';
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
  return h ? `${h}h ${pad(m)}m` : `${m}m ${pad(s)}s`;
}
const fmtInt = n => Number(n || 0).toLocaleString('fr-FR');
const pct = x => (Math.round((x || 0) * 1000) / 10).toLocaleString('fr-FR') + ' %';
function initials(c) {
  const src = (c.name || c.company || '').trim();
  if (!src) return '#';
  const parts = src.split(/\s+/);
  return ((parts[0] || '')[0] + ((parts[1] || '')[0] || '')).toUpperCase();
}
const AV = [['#EAF6FE', '#005D9B'], ['#E3EEF9', '#064C7D'], ['#DCE8F5', '#0A3F66'], ['#F9DCDC', '#A61616'], ['#E8EEF5', '#344B69']];
function avatar(c, cls = '') {
  const [bg, fg] = AV[(c.id || 0) % AV.length];
  return `<span class="avatar ${cls}" style="background:${bg};color:${fg}">${esc(initials(c))}</span>`;
}
function toLocalInput(d) { return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`; }

// ---------- Référentiels ----------
const OUTCOMES = {
  '': ['En attente', 'b-wait'],
  connecte: ['Conversation', 'b-conv'],
  pas_de_reponse: ['Pas de réponse', 'b-nr'],
  pas_de_sonnerie: ['Ne sonne pas', 'b-nr'],
  occupe: ['Occupé', 'b-nr'],
  abandonne: ['Abandonné', 'b-ab'],
  messagerie: ['Messagerie', 'b-vm'],
  machine_rapide: ['Machine filtrée', 'b-mac'],
  echec: ['Échec', 'b-ab'],
  erreur: ['Erreur', 'b-ab'],
  termine: ['Terminé', 'b-wait'],
  annule: ['Remis en file', 'b-wait'],
};
const badge = o => { const [l, c] = OUTCOMES[o || ''] || [o, 'b-wait']; return `<span class="badge ${c}">${esc(l)}</span>`; };
const DISPOS = [
  ['rdv', 'Rendez-vous pris'],
  ['a_suivre', 'À suivre'],
  ['pas_interesse', 'Pas intéressé'],
  ['pas_de_reponse', 'Pas de réponse / Messagerie'],
  ['mauvais_contact', 'Mauvais contact'],
];
const dispoLabel = d => (DISPOS.find(x => x[0] === d) || [null, 'Non renseigné'])[1];

const I = {
  phone: '<svg viewBox="0 0 24 24"><path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2z"/></svg>',
  phones: '<svg viewBox="0 0 24 24"><path d="M15 3h6v6M21 3l-7 7"/><path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2z"/></svg>',
  folder: '<svg viewBox="0 0 24 24"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>',
  csv: '<svg viewBox="0 0 24 24" class="csv"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M9 13h6M9 17h6"/></svg>',
  chev: '<svg viewBox="0 0 24 24" class="chev"><path d="m6 9 6 6 6-6"/></svg>',
  spark: '<svg viewBox="0 0 24 24" style="color:var(--orange)"><path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/><path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z"/></svg>',
  headset: '<svg viewBox="0 0 24 24"><path d="M3 14v-2a9 9 0 0 1 18 0v2"/><path d="M21 15a2 2 0 0 1-2 2h-1v-6h1a2 2 0 0 1 2 2zM3 15a2 2 0 0 0 2 2h1v-6H5a2 2 0 0 0-2 2z"/><path d="M19 17v1a3 3 0 0 1-3 3h-3"/></svg>',
  play: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="m10 8.5 5 3.5-5 3.5z" fill="currentColor"/></svg>',
  pause: '<svg viewBox="0 0 24 24"><path d="M9 6v12M15 6v12"/></svg>',
  stop: '<svg viewBox="0 0 24 24"><rect x="6" y="6" width="12" height="12" rx="2"/></svg>',
  search: '<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>',
  plus: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 8v8M8 12h8"/></svg>',
  card: '<svg viewBox="0 0 24 24"><rect x="4" y="3" width="16" height="18" rx="2"/><circle cx="12" cy="10" r="3"/><path d="M8 17c.8-1.8 2.2-2.6 4-2.6s3.2.8 4 2.6M9 3v2M15 3v2"/></svg>',
  trash: '<svg viewBox="0 0 24 24"><path d="M4 7h16M10 11v6M14 11v6M5 7l1 13a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1l1-13M9 7V4h6v3"/></svg>',
  download: '<svg viewBox="0 0 24 24"><path d="M12 3v12M7 10l5 5 5-5M5 21h14"/></svg>',
  refresh: '<svg viewBox="0 0 24 24"><path d="M21 12a9 9 0 1 1-2.6-6.4L21 8"/><path d="M21 3v5h-5"/></svg>',
  pencil: '<svg viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16z"/></svg>',
  check: '<svg viewBox="0 0 24 24"><path d="m5 12 5 5 9-10"/></svg>',
  sort: '<svg viewBox="0 0 24 24" style="width:14px;height:14px"><path d="M7 4v16M3 8l4-4 4 4M17 20V4M13 16l4 4 4-4"/></svg>',
  close: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg>',
  clock: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
  timer: '<svg viewBox="0 0 24 24"><circle cx="12" cy="13" r="8"/><path d="M12 9v4l2 2M9 2h6"/></svg>',
  thumb: '<svg viewBox="0 0 24 24"><path d="M7 10v11H4V10zM7 10l4-8a2.5 2.5 0 0 1 2.5 2.5V8h5.5a2 2 0 0 1 2 2.3l-1.4 8.5a2 2 0 0 1-2 1.7H7"/></svg>',
  live: '<svg viewBox="0 0 24 24"><path d="M2 12h4l3-8 4 16 3-8h6"/></svg>',
  euro: '<svg viewBox="0 0 24 24"><path d="M18 6.5A7 7 0 1 0 18 17.5M4 10h10M4 14h10"/></svg>',
  arrowL: '<svg viewBox="0 0 24 24"><path d="m15 6-6 6 6 6"/></svg>',
  arrowR: '<svg viewBox="0 0 24 24"><path d="m9 6 6 6-6 6"/></svg>',
  cal: '<svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/></svg>',
};

// =====================================================================
//  État global
// =====================================================================
let S = null;            // état temps réel envoyé par le serveur
let ME = { name: '', callerId: '', users: [] };   // la personne connectée
let page = 'dialer';
let openMenu = null;     // 'files' | 'settings' | null
const T = { listId: null, q: '', outcome: '', disposition: '', sort: '', limit: 100, items: [], total: 0 };  // listId = fichier affiché
const Q = { contactId: null, choice: null, notes: '', rdvAt: '' };
let tableSig = '';

// =====================================================================
//  Casque (Twilio Voice SDK)
// =====================================================================
let device = null, agentCall = null, hsState = 'off';
let speakingMs = 0, lastVol = 0, confirmSent = null;

async function getToken() {
  const r = await fetch('/api/token');
  if (!r.ok) throw new Error('jeton refusé');
  return (await r.json()).token;
}
async function toggleHeadset() {
  if (agentCall) { agentCall.disconnect(); return; }
  if (otherInSession()) { toast(`Non, ${S.session.user} est en appel en ce moment.`); return; }
  hsState = 'wait'; renderAll();
  try {
    if (!device) {
      device = new Twilio.Device(await getToken(), { edge: ['dublin', 'frankfurt'], codecPreferences: ['opus', 'pcmu'], closeProtection: 'Un appel est en cours, quitter ?' });
      device.on('tokenWillExpire', async () => device.updateToken(await getToken()));
      device.on('error', e => toast('Casque : ' + (e.message || e)));
    }
    agentCall = await device.connect();
    agentCall.on('accept', async () => {
      const r = await post('/api/agent', { ready: true });
      if (r.error) { toast(r.error); agentCall.disconnect(); return; }
      hsState = 'on'; renderAll();
    });
    agentCall.on('disconnect', () => { agentCall = null; hsState = 'off'; post('/api/agent', { ready: false }); renderAll(); });
    agentCall.on('error', e => toast('Casque : ' + (e.message || e)));
    agentCall.on('volume', onVolume);
  } catch (e) {
    hsState = 'off'; renderAll();
    toast('Casque non connecté : ' + (e.message || e) + ' — autorise le micro dans Chrome.');
  }
}
// Dès que tu parles ~250 ms à un décroché non confirmé, on confirme « humain » : les autres lignes raccrochent.
function onVolume(v) {
  const now = performance.now();
  const dt = lastVol ? Math.min(200, now - lastVol) : 0;
  lastVol = now;
  const thr = S ? S.settings.micThreshold : 0.05;
  const m = $('#micLvl'); if (m) m.style.width = Math.min(100, v * 250) + '%';
  const b = S && S.batch;
  if (!b || !b.winner || b.confirmed) { speakingMs = 0; return; }
  speakingMs = v > thr ? speakingMs + dt : Math.max(0, speakingMs - dt / 2);
  const key = b.id + ':' + b.winner;
  if (speakingMs >= 250 && confirmSent !== key) { confirmSent = key; post('/api/confirm'); }
}

const otherInSession = () => !!(S && S.session.user && S.session.user !== ME.name && S.session.agentReady);

// =====================================================================
//  Actions
// =====================================================================
const act = {
  start: async () => {
    if (otherInSession()) { toast(`Non, ${S.session.user} est en appel en ce moment.`); return; }
    // Démarre sur le fichier affiché
    if (T.listId && T.listId !== S.settings.activeListId) { const s1 = await post(`/api/lists/${T.listId}/select`); if (s1.error) { toast(s1.error); return; } }
    const r = await post('/api/start'); if (r.error) toast(r.error);
  },
  pause: () => post('/api/pause'),
  stop: () => post('/api/stop'),
  confirm: () => { const b = S && S.batch; if (b && b.winner) { confirmSent = b.id + ':' + b.winner; post('/api/confirm', { manual: true }); } },
  voicemail: () => { if (S && S.winnerContact) post('/api/voicemail'); },
  hangup: () => { if (S && S.winnerContact) post('/api/hangup'); },
  async selectList(id) {
    openMenu = null;
    T.listId = id; T.limit = 100;
    // Si personne d'autre n'appelle et qu'aucun lot ne tourne, ce fichier devient aussi celui qu'on appelle
    if (!otherInSession() && !(S.batch && !S.batch.done)) await post(`/api/lists/${id}/select`);
    renderTopbar(); refreshTable(true);
  },
  async renameList(id, name) { const n = prompt('Nouveau nom du fichier', name); if (n) { await post(`/api/lists/${id}/rename`, { name: n }); } },
  async deleteList(id, name) { if (!confirm(`Supprimer le fichier « ${name} » et tous ses contacts ?`)) return; const r = await post(`/api/lists/${id}/delete`); if (r.error) toast(r.error); refreshTable(true); },
  importFile() { openMenu = null; renderAll(); $('#csvFile').click(); },
  async requeue() { const id = viewList() && viewList().id; if (!id) return; const r = await post(`/api/lists/${id}/requeue`); toast(`${r.requeued || 0} contacts remis à appeler`); refreshTable(true); },
  async callOne(id) { const r = await post(`/api/contacts/${id}/call`); if (r.error) toast(r.error); },
  async delContact(id) { if (!confirm('Supprimer ce contact ?')) return; await post(`/api/contacts/${id}/delete`); refreshTable(true); },
  async setDispo(id, d) {
    if (d === 'rdv') { openDrawer(id, { askRdv: true }); }
    const r = await post('/api/disposition', { contactId: id, disposition: d });
    if (r.error) toast(r.error);
    refreshTable(true);
  },
};

// Qualification de l'appel (panneau pendant / après la conversation)
function qualifTarget() {
  if (!S) return null;
  if (S.pendingDisposition) return S.pendingDisposition;
  if (S.batch && S.batch.confirmed && S.winnerContact) return S.winnerContact;
  return null;
}
async function choose(d) {
  const c = qualifTarget();
  if (!c) return;
  Q.choice = d;
  if (d === 'rdv') {
    if (!Q.rdvAt) { const t = new Date(); t.setDate(t.getDate() + 1); t.setHours(10, 0, 0, 0); Q.rdvAt = toLocalInput(t); }
    renderQualif(true);
    setTimeout(() => { const i = $('#qRdv'); if (i) i.focus(); }, 30);
    return;
  }
  await post('/api/disposition', { contactId: c.id, disposition: d, notes: Q.notes });
  Q.contactId = null;
  refreshTable(true);
}
async function validateRdv() {
  const c = qualifTarget();
  if (!c || Q.choice !== 'rdv') return;
  await post('/api/disposition', { contactId: c.id, disposition: 'rdv', notes: Q.notes, rdvAt: Q.rdvAt ? new Date(Q.rdvAt).toISOString() : null });
  toast('Rendez-vous enregistré dans l\'agenda');
  Q.contactId = null;
  refreshTable(true);
}

// =====================================================================
//  Page DIALER
// =====================================================================
function mountDialer() {
  $('#view').innerHTML = `
    <div id="tb"></div>
    <div id="kpis"></div>
    <div id="liveZone"></div>
    <div id="qualifZone"></div>
    <div class="toolbar">
      <label class="search">${I.search}<input id="q" placeholder="Rechercher un contact…" value="${esc(T.q)}"></label>
      <label class="chip ${T.disposition ? 'on' : ''}" id="chipDispo">${I.plus}<span>${T.disposition ? esc(T.disposition === 'non_renseigne' ? 'Non renseigné' : dispoLabel(T.disposition)) : 'Résultat d\'appel'}</span>
        <select id="fDispo"><option value="">Tous les résultats</option><option value="non_renseigne">Non renseigné</option>${DISPOS.map(([v, l]) => `<option value="${v}" ${T.disposition === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      <label class="chip ${T.outcome ? 'on' : ''}" id="chipOut">${I.plus}<span>${T.outcome ? esc((OUTCOMES[T.outcome === 'en_attente' ? '' : T.outcome] || [T.outcome])[0]) : 'Dernier appel'}</span>
        <select id="fOut"><option value="">Tous</option><option value="en_attente">En attente</option>${['connecte', 'pas_de_reponse', 'abandonne', 'messagerie', 'machine_rapide', 'occupe', 'echec'].map(o => `<option value="${o}" ${T.outcome === o ? 'selected' : ''}>${OUTCOMES[o][0]}</option>`).join('')}</select></label>
      <div class="spacer"></div>
      <button class="btn sm ghost" onclick="act.requeue()" title="Remet à appeler les non-joints et abandonnés sans résultat">${I.refresh} Relancer les non-joints</button>
      <a class="icon-btn sm" id="exportBtn" href="/api/export.csv" title="Exporter le fichier avec les résultats">${I.download}</a>
    </div>
    <div class="card table-card" id="tableZone"></div>`;
  let deb;
  $('#q').addEventListener('input', e => { clearTimeout(deb); deb = setTimeout(() => { T.q = e.target.value; T.limit = 100; refreshTable(true); }, 250); });
  $('#fDispo').addEventListener('change', e => { T.disposition = e.target.value; T.limit = 100; mountDialer(); refreshTable(true); });
  $('#fOut').addEventListener('change', e => { T.outcome = e.target.value; T.limit = 100; mountDialer(); refreshTable(true); });
  renderDialer();
  renderTable();
}

function activeList() { return S && S.lists.find(l => l.id === S.settings.activeListId); }
// Fichier affiché dans le tableau (peut différer du fichier en cours d'appel par quelqu'un d'autre)
function viewList() {
  if (!S) return null;
  let l = T.listId && S.lists.find(x => x.id === T.listId);
  if (!l) { l = activeList() || S.lists[S.lists.length - 1] || null; T.listId = l ? l.id : null; }
  return l;
}

function renderTopbar() {
  const tb = $('#tb');
  if (!tb || !S) return;
  if (document.activeElement && document.activeElement.closest && document.activeElement.closest('.set')) return; // ne pas casser une saisie
  const l = viewList();
  const al = activeList();
  const s = S.session;
  const busy = S.batch && !S.batch.done;
  const started = S.today.appels > 0;
  const myNum = ME.callerId || S.callerId;
  const startBtn = otherInSession()
    ? `<span class="badge b-nr" style="height:44px;padding:0 16px;border-radius:12px;font-size:13px" title="Tu peux importer, consulter et qualifier ; les appels sont bloqués">🔒 ${esc(S.session.user)} est en appel${al ? ' · ' + esc(al.name) : ''}</span>`
    : s.running
    ? `<button class="btn" onclick="act.pause()">${I.pause} Pause</button><button class="icon-btn" title="Arrêter et raccrocher les lignes qui sonnent" onclick="act.stop()">${I.stop}</button>`
    : `<button class="btn primary" ${s.agentReady && l ? '' : 'disabled'} onclick="act.start()" title="${s.agentReady ? '' : 'Connecte d\'abord ton casque'}">${I.play} ${started ? 'Continuer' : 'Démarrer'}</button>${busy ? `<button class="icon-btn" title="Raccrocher les lignes qui sonnent" onclick="act.stop()">${I.stop}</button>` : ''}`;
  tb.innerHTML = `
    <div class="topbar">
      <h1 class="h1">Dialer<span class="dot"></span></h1>
      <div class="menu-wrap">
        <button class="pill" onclick="toggleMenu('files')">${I.folder}<span class="file-name">${l ? esc(l.name) : 'Importer un fichier de leads'}</span>${l ? I.csv : ''}${I.chev}</button>
        ${openMenu === 'files' ? filesMenu() : ''}
      </div>
      <div class="vsep"></div>
      <span class="count-pill"><b>${fmtInt(l ? l.total : 0)}</b> contacts${l ? ` · <b>${fmtInt(l.aAppeler)}</b> à appeler` : ''}${l && al && l.id !== al.id && s.agentReady ? ` <span class="muted">· appels en cours sur « ${esc(al.name)} »</span>` : ''}</span>
      <div class="spacer"></div>
      <div class="menu-wrap">
        <button class="pill" onclick="toggleMenu('settings')">${I.phone}<span class="num">${esc(fmtPhone(myNum))}</span><span class="sep"></span>${S.settings.smartSequence ? I.spark : ''}${I.phones}<span class="lines-n">${S.settings.lines}</span>${I.chev}</button>
        ${openMenu === 'settings' ? settingsMenu() : ''}
      </div>
      <button class="icon-btn ${hsState === 'on' ? 'on' : hsState === 'wait' ? 'wait' : ''}" ${otherInSession() ? 'disabled style="opacity:.4"' : ''} title="${hsState === 'on' ? 'Casque connecté — cliquer pour déconnecter' : 'Connecter le casque'}" onclick="toggleHeadset()">${I.headset}</button>
      ${startBtn}
    </div>`;
}

function filesMenu() {
  const lists = [...S.lists].reverse();
  return `<div class="menu" onclick="event.stopPropagation()">
    <div class="menu-title label">Fichiers de leads</div>
    ${lists.map(l => `<div class="menu-item ${l.id === T.listId ? 'active' : ''}" onclick="act.selectList(${l.id})">
      ${I.csv}<div class="grow"><div class="t">${esc(l.name)}${l.id === S.settings.activeListId && S.session.agentReady ? ` <span class="badge b-conv" style="height:20px;font-size:11px">📞 ${esc(S.session.user || '')}</span>` : ''}</div><div class="s">${fmtInt(l.total)} contacts · ${fmtInt(l.aAppeler)} à appeler${l.rdv ? ` · ${l.rdv} RDV` : ''}${l.importedBy ? ` · importé par ${esc(l.importedBy)}` : ''}</div></div>
      <div class="acts"><button title="Renommer" onclick="event.stopPropagation();act.renameList(${l.id}, ${esc(JSON.stringify(l.name))})">${I.pencil}</button><button title="Supprimer" onclick="event.stopPropagation();act.deleteList(${l.id}, ${esc(JSON.stringify(l.name))})">${I.trash}</button></div>
    </div>`).join('') || '<div class="menu-item"><div class="s">Aucun fichier pour l\'instant</div></div>'}
    <hr><div class="menu-item menu-import" onclick="act.importFile()">${I.plus} Importer un export de leads (CSV)…</div>
    <a class="menu-item" style="text-decoration:none" href="/api/sauvegarde.json">${I.download}<div class="grow"><div class="t" style="font-weight:600">Télécharger une sauvegarde complète</div><div class="s">Fichiers, résultats, RDV et historique — à faire une fois par semaine</div></div></a>
  </div>`;
}

function settingsMenu() {
  const st = S.settings;
  const tg = (k, on) => `<label class="toggle"><input type="checkbox" ${on ? 'checked' : ''} onchange="saveSetting('${k}', this.checked)"><span></span></label>`;
  const nb = (k, v, step, min, max) => `<input type="number" value="${v}" step="${step}" min="${min}" max="${max}" onchange="saveSetting('${k}', Number(this.value))">`;
  return `<div class="menu right set" onclick="event.stopPropagation()">
    <div class="set-row"><div><div class="t">Ton numéro d'appel</div><div class="d">${esc(ME.name)} · défini dans la configuration (USERS)</div></div><span class="ro">${esc(fmtPhone(ME.callerId || S.callerId))}</span></div>
    <div class="set-row"><div><div class="t">Appels simultanés</div><div class="d">Numéros composés en même temps</div></div>
      <select onchange="saveSetting('lines', Number(this.value))">${[1, 2, 3, 4, 5].map(n => `<option ${n === st.lines ? 'selected' : ''}>${n}</option>`).join('')}</select></div>
    <div class="set-row"><div><div class="t">Séquence intelligente</div><div class="d">Priorise les jamais-appelés puis fait tourner équitablement les rappels. Désactivé : ordre du fichier, de haut en bas.</div></div>${tg('smartSequence', st.smartSequence)}</div>
    <div class="set-row"><div><div class="t">Écran Live pendant les appels</div><div class="d">Affiche une carte par appel en cours.</div></div>${tg('liveScreen', st.liveScreen)}</div>
    <div class="set-row"><div><div class="t">Détection automatique de répondeur</div><div class="d">Twilio écoute le début de chaque décroché et coupe les messageries tout seul (environ 0,0075 $ par appel). Tu restes connecté pendant l'analyse : aucun blanc pour le prospect.</div></div>${tg('amd', st.amd)}</div>
    <div class="set-row"><div><div class="t">Parole continue = messagerie après</div><div class="d">Millisecondes. Plus bas = coupe plus vite, mais risque de couper un « Société X, bonjour… »</div></div>${nb('amdSpeechMs', st.amdSpeechMs, 100, 1000, 6000)}</div>
    <div class="set-row"><div><div class="t">Décroché « machine » si moins de</div><div class="d">Secondes de sonnerie (mode avion, refus, annonce)</div></div>${nb('minRing', st.minRing, 0.5, 0, 10)}</div>
    <div class="set-row"><div><div class="t">Raccrocher sans réponse après</div><div class="d">Secondes de sonnerie, avant la messagerie</div></div>${nb('maxRing', st.maxRing, 1, 5, 60)}</div>
    <div class="set-row"><div><div class="t">Rappeler un non-joint après</div><div class="d">Minutes</div></div>${nb('retryAfterMin', st.retryAfterMin, 15, 0, 10080)}</div>
    <div class="set-row"><div><div class="t">Tentatives max par contact</div></div>${nb('maxAttempts', st.maxAttempts, 1, 1, 10)}</div>
    <div class="set-row"><div><div class="t">Sensibilité de ta voix</div><div class="d">Seuil du micro qui confirme « humain » (plus bas = plus sensible)</div></div>${nb('micThreshold', st.micThreshold, 0.005, 0.005, 0.5)}</div>
  </div>`;
}
async function saveSetting(k, v) { await post('/api/settings', { [k]: v }); }
function toggleMenu(m) { openMenu = openMenu === m ? null : m; renderTopbar(); }
document.addEventListener('click', e => { if (openMenu && !e.target.closest('.menu-wrap')) { openMenu = null; renderTopbar(); } });

function renderKpis() {
  const z = $('#kpis'); if (!z || !S) return;
  const t = S.today;
  z.innerHTML = `<div class="card kpis">
    <div class="kpi"><div class="label">Appels aujourd'hui</div><div class="v">${fmtInt(t.appels)}</div></div>
    <div class="kpi hl"><div class="label">Conversations</div><div class="v">${fmtInt(t.connectes)}</div></div>
    <div class="kpi"><div class="label">RDV</div><div class="v">${fmtInt(t.rdv)}</div></div>
    <div class="kpi"><div class="label">Taux de conversation</div><div class="v">${pct(t.tauxConversation)}</div></div>
    <div class="kpi"><div class="label">Cadence</div><div class="v">${fmtInt(t.appelsParHeure)}<small>appels/h</small></div></div>
    <div class="kpi"><div class="label">Coût estimé</div><div class="v">${(t.coutEstimeUSD || 0).toLocaleString('fr-FR', { minimumFractionDigits: 2 })}<small>$</small></div></div>
  </div>`;
}

// --- Affichage des colonnes importées -------------------------------------
// Les fichiers de prospection charrient beaucoup de colonnes techniques (siren, codes,
// métadonnées d'export). Pendant un appel, on ne montre que ce qui aide à parler au prospect.
const FIELD_NOISE = /^(siren|siret|siret_siege|code_ape|forme_juridique|date_creation|methode_genre|contact_source|dirigeante?_role|nombre_etablissements_ouverts|adresse_numero|adresse_type_voie|adresse_complement|justification_potentiel_ia|priorite_ia|id|uuid|ref|reference)$/i;
const FIELD_ORDER = ['fonction', 'poste', 'role', 'secteur', 'secteur_cible', 'activite', 'ville', 'commune', 'commune_siege', 'code_postal', 'code_postal_siege', 'effectif', 'tranche_effectif_sirene', 'nombre_salarie_rne', 'nom_commercial', 'email', 'mail', 'site', 'pappers', 'notes'];

function prettyLabel(k) {
  const s = String(k).replace(/[_-]+/g, ' ').trim();
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function usefulFields(fields, max = 8) {
  const all = Object.entries(fields || {}).filter(([k, v]) => String(v).trim() !== '' && !FIELD_NOISE.test(k));
  const rank = k => {
    const i = FIELD_ORDER.findIndex(f => k.toLowerCase().includes(f));
    return i === -1 ? FIELD_ORDER.length : i;
  };
  return all.sort((a, b) => rank(a[0]) - rank(b[0])).slice(0, max);
}

// Lien Pappers d'une fiche : URL importée depuis la colonne « Papers/Pappers » du CSV,
// ou, à défaut, une recherche Pappers sur la valeur de la colonne (nom ou SIREN).
const PAPPERS_KEY = /pappers|papers/i;
function pappersLink(fields) {
  const e = Object.entries(fields || {}).find(([k, v]) => PAPPERS_KEY.test(k) && String(v).trim() !== '');
  if (!e) return null;
  const v = String(e[1]).trim();
  if (/^https?:\/\//i.test(v)) return { href: v };
  return { href: 'https://www.pappers.fr/recherche?q=' + encodeURIComponent(v) };
}

function renderLive() {
  const z = $('#liveZone'); if (!z || !S) return;
  const b = S.batch, s = S.session, w = S.winnerContact;
  const show = S.settings.liveScreen && (s.running || (b && !b.done) || w);
  if (!show) { z.innerHTML = ''; return; }
  let focus;
  if (w) {
    const ln = b.lines.find(l => l.winner);
    const papers = pappersLink(w.fields);
    const fields = usefulFields(w.fields, 8).filter(([k]) => !PAPPERS_KEY.test(k));
    focus = `<div class="card focus ${b.confirmed ? 'human' : 'unconfirmed'}">
      <span class="state">${b.confirmed ? '● En conversation' : '● Décroché — parle si c\'est un humain'}</span>
      <span class="label" style="float:right;margin-top:6px">${ln && ln.ringDelay != null ? `Décroché à ${ln.ringDelay.toFixed(1)} s` : ''}</span>
      <div class="who">${avatar(w)}<div style="min-width:0"><div class="name">${esc(w.name || 'Sans nom')}</div><div class="comp">${esc(w.company || '')}</div></div></div>
      <div class="tel">${esc(fmtPhone(w.phone))}</div>
      ${papers ? `<a class="btn sm papers-link" href="${esc(papers.href)}" target="_blank" rel="noopener">Ouvrir sur Pappers ↗</a>` : ''}
      ${fields.length ? `<dl class="fields">${fields.map(([k, v]) => `<dt>${esc(prettyLabel(k))}</dt><dd>${/^https?:\/\//i.test(String(v)) ? `<a href="${esc(v)}" target="_blank" rel="noopener">${esc(v)}</a>` : esc(v)}</dd>`).join('')}</dl>` : ''}
      <div class="acts">
        ${b.confirmed ? '' : `<button class="btn sm act-ok" onclick="act.confirm()">Humain <kbd>ESPACE</kbd></button>`}
        ${S.settings.amd && !b.confirmed ? '<span class="label" style="align-self:center">Analyse répondeur…</span>' : ''}
        <button class="btn sm act-vm" onclick="act.voicemail()">Répondeur <kbd>R</kbd></button>
        <button class="btn sm act-end" onclick="act.hangup()">Raccrocher <kbd>H</kbd></button>
      </div>
      <div class="mic"><span class="label">Ta voix</span><div class="meter"><i id="micLvl"></i><b style="left:${Math.min(100, S.settings.micThreshold * 250)}%"></b></div></div>
    </div>`;
  } else {
    focus = `<div class="card focus"><span class="state">${s.running ? '● Appels en cours' : '● En pause'}</span>
      <div class="idle"><b>${s.running ? 'En attente d\'un décroché…' : 'Lot en cours de fin'}</b>Le premier qui décroche après ${S.settings.minRing.toLocaleString('fr-FR')} s de sonnerie t'est passé immédiatement.</div></div>`;
  }
  const lines = (b ? b.lines : []).map(l => {
    let cls = 'ln', st, bar = '';
    if (l.winner) { cls += ' win'; st = `<span>${b.confirmed ? 'En conversation' : 'En ligne avec toi'}</span>`; }
    else if (l.status === 'ringing') {
      cls += ' ring';
      const p = l.ringingFor != null ? Math.min(100, (l.ringingFor / S.settings.maxRing) * 100) : 0;
      st = `<span>Sonne…</span><span class="mono">${l.ringingFor != null ? Math.floor(l.ringingFor) + ' s' : ''}</span>`;
      bar = `<div class="bar"><i style="width:${p}%"></i></div>`;
    } else if (['lancement', 'compose', 'queued', 'initiated'].includes(l.status)) st = '<span class="muted">Composition…</span>';
    else { cls += ' dead'; st = badge(l.outcome) + (l.ringDelay != null ? `<span class="mono">${l.ringDelay.toFixed(1)} s</span>` : ''); }
    return `<div class="${cls}"><div class="top">${avatar({ id: l.contactId, name: l.name, company: l.company })}<div style="min-width:0"><div class="n">${esc(l.name || fmtPhone(l.phone))}</div><div class="c">${esc(l.company || fmtPhone(l.phone))}</div></div></div><div class="st">${st}</div>${bar}</div>`;
  }).join('');
  z.innerHTML = `<div class="live">${focus}<div class="lines">${lines || '<div class="ln dead"><div class="muted">Préparation du lot…</div></div>'}</div></div>`;
}

function renderQualif(force) {
  const z = $('#qualifZone'); if (!z) return;
  const c = qualifTarget();
  if (!c) { if (z.innerHTML) z.innerHTML = ''; Q.contactId = null; return; }
  if (Q.contactId !== c.id) { Q.contactId = c.id; Q.choice = c.disposition || null; Q.notes = c.notes || ''; Q.rdvAt = c.rdvAt ? toLocalInput(new Date(c.rdvAt)) : ''; force = true; }
  if (!force && z.innerHTML) return;
  z.innerHTML = `<div class="card qualif">
    <div class="row1"><span class="label">Résultat de l'appel</span><span class="ttl">${esc(c.name || fmtPhone(c.phone))}${c.company ? ' — ' + esc(c.company) : ''}</span><span class="muted">${S.pendingDisposition ? 'Choisis un résultat pour lancer la suite' : 'Tu peux qualifier pendant la conversation'}</span></div>
    <div class="choices">${DISPOS.map(([v, l], i) => `<button class="choice ${Q.choice === v ? 'sel' : ''}" onclick="choose('${v}')"><span class="dot d-${v}"></span>${l} <kbd>${i + 1}</kbd></button>`).join('')}</div>
    <div class="more">
      ${Q.choice === 'rdv' ? `<input type="datetime-local" id="qRdv" value="${esc(Q.rdvAt)}" oninput="Q.rdvAt=this.value"><button class="btn primary" onclick="validateRdv()">${I.cal} Valider le RDV <kbd>⏎</kbd></button>` : ''}
      <textarea id="qNotes" placeholder="Notes sur l'appel…" oninput="Q.notes=this.value">${esc(Q.notes)}</textarea>
    </div>
  </div>`;
}

function renderDialer() {
  renderTopbar(); renderKpis(); renderLive(); renderQualif(false);
}

// ---------- Tableau ----------
async function refreshTable(force) {
  if (page !== 'dialer' || !S) return;
  const l = viewList();
  if (!l) { T.items = []; T.total = 0; renderTable(); return; }
  const ex = $('#exportBtn'); if (ex) ex.href = '/api/export.csv?list=' + l.id;
  const qs = new URLSearchParams({ listId: l.id, q: T.q, outcome: T.outcome, disposition: T.disposition, sort: T.sort, limit: T.limit });
  const r = await api('/api/contacts?' + qs);
  T.items = r.items || []; T.total = r.total || 0;
  renderTable();
}
function sortBy(a, b) { T.sort = T.sort === a ? b : a; refreshTable(true); }
function renderTable() {
  const z = $('#tableZone'); if (!z) return;
  if (!S || !viewList()) {
    z.innerHTML = `<div class="empty"><div class="big">Importe ton premier fichier de leads</div>Un export CSV avec une colonne téléphone. Nom, prénom, société et toutes les autres colonnes s'afficheront pendant l'appel.<br><button class="btn primary" onclick="act.importFile()">${I.plus} Importer un CSV</button></div>`;
    return;
  }
  const calling = new Set(S.batch && !S.batch.done ? S.batch.lines.map(l => l.contactId) : []);
  const rows = T.items.map(c => {
    const sub = [c.fields && (c.fields.fonction || c.fields.Fonction || c.fields.ville || c.fields.Ville), c.company].filter(Boolean).join(' · ');
    return `<tr class="${calling.has(c.id) ? 'calling' : ''}">
      <td><span class="tries">${c.attempts}</span></td>
      <td><label class="res"><span class="dot ${c.disposition ? 'd-' + c.disposition : ''}"></span><span>${esc(dispoLabel(c.disposition))}</span>${I.chev}
        <select onchange="act.setDispo(${c.id}, this.value)"><option value="" ${!c.disposition ? 'selected' : ''}>Non renseigné</option>${DISPOS.map(([v, l]) => `<option value="${v}" ${c.disposition === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label></td>
      <td><div class="contact clickable" onclick="openDrawer(${c.id})" title="Ouvrir / modifier la fiche">${avatar(c)}<div style="min-width:0"><div class="n">${esc(c.name || '—')}</div><div class="c">${esc(sub)}</div></div></div></td>
      <td class="phone">${esc(fmtPhone(c.phone))}</td>
      <td>${calling.has(c.id) ? '<span class="badge b-nr">En cours…</span>' : badge(c.lastOutcome)}${c.lastCallAt ? `<div class="when">${fmtWhen(c.lastCallAt)}</div>` : ''}${c.rdvAt ? `<div class="when" style="color:var(--ok)">RDV ${fmtWhen(c.rdvAt)}</div>` : ''}</td>
      <td><div class="row-acts">
        <button class="icon-btn sm" title="Appeler ce contact" onclick="act.callOne(${c.id})">${I.phone}</button>
        <button class="icon-btn sm" title="Modifier la fiche" onclick="openDrawer(${c.id})">${I.pencil}</button>
        <button class="icon-btn sm" title="Supprimer" onclick="act.delContact(${c.id})">${I.trash}</button>
      </div></td></tr>`;
  }).join('');
  z.innerHTML = `<table>
    <thead><tr>
      <th class="sortable" style="width:80px"><span class="label" onclick="sortBy('attempts_desc','attempts_asc')">${I.phone.replace('<svg', '<svg style="width:15px;height:15px"')}${I.sort}</span></th>
      <th style="width:230px"><span class="label">Résultat d'appel</span></th>
      <th><span class="label">Contact</span></th>
      <th style="width:170px"><span class="label">Téléphone</span></th>
      <th class="sortable" style="width:200px"><span class="label" onclick="sortBy('last_desc','last_asc')">Dernier appel ${I.sort}</span></th>
      <th style="width:150px"><span class="label">Actions</span></th>
    </tr></thead>
    <tbody>${rows || `<tr><td colspan="6"><div class="empty">Aucun contact ne correspond.</div></td></tr>`}</tbody>
  </table>
  <div class="table-foot"><span><b>${fmtInt(T.total)}</b> contacts</span>${T.items.length < T.total ? `<button class="btn sm" onclick="T.limit+=200;refreshTable(true)">Afficher plus</button>` : ''}</div>`;
}

// =====================================================================
//  Fiche contact (panneau latéral)
// =====================================================================
async function openDrawer(id, opts = {}) {
  const c = await api('/api/contacts/' + id);
  if (c.error) { toast(c.error); return; }
  const d = $('#drawer');
  const rdvVal = c.rdvAt ? toLocalInput(new Date(c.rdvAt)) : (opts.askRdv ? (() => { const t = new Date(); t.setDate(t.getDate() + 1); t.setHours(10, 0, 0, 0); return toLocalInput(t); })() : '');
  const gcal = c.rdvAt ? (() => {
    const s = new Date(c.rdvAt), e = new Date(s.getTime() + 30 * 60000);
    const f = x => x.toISOString().replace(/[-:]|\.\d{3}/g, '');
    return `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent('RDV Drone Éclat — ' + (c.name || '') + (c.company ? ' (' + c.company + ')' : ''))}&dates=${f(s)}/${f(e)}&details=${encodeURIComponent('Tél : ' + fmtPhone(c.phone) + (c.notes ? '\n' + c.notes : ''))}`;
  })() : '';
  d.innerHTML = `
    <div class="dhead">${avatar(c)}<div style="flex:1;min-width:0"><div style="font-weight:800;font-size:18px">${esc(c.name || 'Sans nom')}</div><div class="muted">${esc(c.company || '')}</div></div>
      <button class="icon-btn sm" onclick="closeDrawer()">${I.close}</button></div>
    <div class="dbody">
      <div class="when" style="margin-top:0">${esc(c.listName)} · ${c.attempts} appel${c.attempts > 1 ? 's' : ''}</div>
      <div class="label sec">Contact</div>
      <div class="edit-grid">
        <label>Nom<input id="dName" value="${esc(c.name || '')}" placeholder="Prénom Nom"></label>
        <label>Société<input id="dCompany" value="${esc(c.company || '')}" placeholder="Société"></label>
        <label>Téléphone<input id="dPhone" class="mono-in" value="${esc(fmtPhone(c.phone))}" placeholder="06 12 34 56 78"></label>
        <label>E-mail<input id="dEmail" type="email" value="${esc((Object.entries(c.fields || {}).find(([k]) => /^e-?mail$|courriel/i.test(k)) || [])[1] || '')}" placeholder="prenom@societe.fr"></label>
      </div>
      <div class="label sec">Résultat</div>
      <select id="dDispo"><option value="">Non renseigné</option>${DISPOS.map(([v, l]) => `<option value="${v}" ${c.disposition === v ? 'selected' : ''}>${l}</option>`).join('')}</select>
      <div id="dRdvWrap" class="${(c.disposition === 'rdv' || opts.askRdv) ? '' : 'hidden'}">
        <div class="label sec">Date du rendez-vous</div>
        <input type="datetime-local" id="dRdv" value="${esc(rdvVal)}">
        ${gcal ? `<a class="btn sm" style="margin-top:8px" target="_blank" href="${gcal}">${I.cal} Ajouter à Google Agenda</a>` : ''}
      </div>
      <div class="label sec">Notes</div>
      <textarea id="dNotes">${esc(c.notes || '')}</textarea>
      <div style="display:flex;gap:8px;margin-top:10px"><button class="btn primary sm" onclick="saveDrawer(${c.id})">${I.check} Enregistrer</button><button class="btn sm" onclick="act.callOne(${c.id})">${I.phone} Appeler</button></div>
      <div class="label sec">Informations du fichier</div>
      <dl>${Object.entries(c.fields || {}).map(([k, v]) => `<dt>${esc(k)}</dt><dd>${/^https?:\/\//.test(v) ? `<a href="${esc(v)}" target="_blank">${esc(v)}</a>` : esc(v)}</dd>`).join('') || '<dt>—</dt><dd></dd>'}</dl>
      <div class="label sec">Historique des appels</div>
      <div class="calls">${(c.calls || []).map(x => `<div><span>${fmtWhen(x.at)}</span>${badge(x.outcome)}<span class="mono">${x.duration ? fmtDur(x.duration) : ''}</span></div>`).join('') || '<div class="muted">Pas encore appelé</div>'}</div>
    </div>`;
  d.classList.remove('hidden');
  $('#dDispo').addEventListener('change', e => $('#dRdvWrap').classList.toggle('hidden', e.target.value !== 'rdv'));
  ['#dName', '#dCompany', '#dPhone', '#dEmail'].forEach(sel => $(sel).addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); saveDrawer(c.id); } }));
  if (!opts.askRdv) setTimeout(() => $('#dName').focus(), 50);
}
async function saveDrawer(id) {
  const ed = await post(`/api/contacts/${id}/edit`, { name: $('#dName').value, company: $('#dCompany').value, phone: $('#dPhone').value, email: $('#dEmail').value });
  if (ed.error) { toast(ed.error); return; }
  const disposition = $('#dDispo').value;
  const rdv = $('#dRdv').value;
  await post('/api/disposition', { contactId: id, disposition, notes: $('#dNotes').value, rdvAt: disposition === 'rdv' && rdv ? new Date(rdv).toISOString() : null });
  toast('Fiche enregistrée');
  closeDrawer();
  refreshPage();
}
function closeDrawer() { $('#drawer').classList.add('hidden'); }

// =====================================================================
//  Tooltip (graphiques)
// =====================================================================
function tipOn(e, html) { const t = $('#tip'); t.innerHTML = html; t.classList.remove('hidden'); tipMove(e); }
function tipMove(e) { const t = $('#tip'); const x = Math.min(window.innerWidth - t.offsetWidth - 12, e.clientX + 14); t.style.left = x + 'px'; t.style.top = (e.clientY - t.offsetHeight - 12) + 'px'; }
function tipOff() { $('#tip').classList.add('hidden'); }
document.addEventListener('mouseover', e => { const h = e.target.closest('[data-tip]'); if (h) tipOn(e, h.dataset.tip); });
document.addEventListener('mousemove', e => { if (e.target.closest('[data-tip]')) tipMove(e); });
document.addEventListener('mouseout', e => { if (e.target.closest('[data-tip]')) tipOff(); });

// =====================================================================
//  Périodes
// =====================================================================
const P = { period: 'week', listId: '', outcome: '', tab: 'dash', user: '' };
const userSelect = () => ME.users.length > 1 ? `<select class="select" onchange="P.user=this.value;refreshPage()"><option value="">Toute l'équipe</option>${ME.users.map(u => `<option ${P.user === u ? 'selected' : ''}>${esc(u)}</option>`).join('')}</select>` : '';
function periodRange(p) {
  const now = new Date(); const from = new Date(now); from.setHours(0, 0, 0, 0);
  if (p === 'week') from.setDate(from.getDate() - ((from.getDay() + 6) % 7));
  else if (p === '30') from.setDate(from.getDate() - 29);
  else if (p === 'all') return { from: '', to: '' };
  return { from: from.toISOString(), to: now.toISOString() };
}
const periodSeg = () => `<div class="seg">${[['today', 'Aujourd\'hui'], ['week', 'Cette semaine'], ['30', '30 jours'], ['all', 'Tout']].map(([v, l]) => `<button class="${P.period === v ? 'on' : ''}" onclick="P.period='${v}';refreshPage()">${l}</button>`).join('')}</div>`;
const listSelect = () => `<select class="select" onchange="P.listId=this.value;refreshPage()"><option value="">Tous les fichiers</option>${(S ? S.lists : []).map(l => `<option value="${l.id}" ${String(l.id) === P.listId ? 'selected' : ''}>${esc(l.name)}</option>`).join('')}</select>`;

// =====================================================================
//  Page HISTORIQUE
// =====================================================================
async function renderHistory() {
  const { from, to } = periodRange(P.period);
  const rows = await api('/api/history?' + new URLSearchParams({ from, to, listId: P.listId, outcome: P.outcome, user: P.user, limit: 1000 }));
  $('#view').innerHTML = `
    <div class="topbar"><h1 class="h1">Historique<span class="dot"></span></h1><div class="spacer"></div><a class="btn" href="/api/journal.csv">${I.download} Exporter le journal</a></div>
    <div class="filters">${periodSeg()}${userSelect()}${listSelect()}
      <select class="select" onchange="P.outcome=this.value;refreshPage()"><option value="">Toutes les issues</option>${['connecte', 'pas_de_reponse', 'abandonne', 'messagerie', 'machine_rapide', 'occupe', 'echec'].map(o => `<option value="${o}" ${P.outcome === o ? 'selected' : ''}>${OUTCOMES[o][0]}</option>`).join('')}</select>
      <span class="muted">${fmtInt(rows.length)} appel${rows.length > 1 ? 's' : ''}${rows.length >= 1000 ? ' (1 000 plus récents)' : ''}</span></div>
    <div class="card table-card"><table class="hist">
      <thead><tr><th><span class="label">Date</span></th><th><span class="label">Contact</span></th><th><span class="label">Téléphone</span></th><th><span class="label">Issue</span></th>${ME.users.length > 1 ? '<th><span class="label">Par</span></th>' : ''}<th><span class="label">Sonnerie</span></th><th><span class="label">Durée</span></th><th><span class="label">Résultat</span></th></tr></thead>
      <tbody>${rows.map(r => `<tr style="cursor:pointer" onclick="openDrawer(${r.contactId})">
        <td class="mono" style="text-transform:none;letter-spacing:.02em;color:var(--encre-2)">${fmtWhen(r.at)}</td>
        <td><div class="contact">${avatar({ id: r.contactId, name: r.name, company: r.company }, '')}<div style="min-width:0"><div class="n">${esc(r.name || '—')}</div><div class="c">${esc(r.company || '')}</div></div></div></td>
        <td class="phone">${esc(fmtPhone(r.phone))}</td><td>${badge(r.outcome)}</td>${ME.users.length > 1 ? `<td>${esc(r.user || '—')}</td>` : ''}
        <td class="phone">${r.ringDelay != null ? String(r.ringDelay).replace('.', ',') + ' s' : '—'}</td>
        <td class="phone">${r.duration ? fmtDur(r.duration) : '—'}</td>
        <td>${r.disposition ? `<span class="res" style="height:28px"><span class="dot d-${r.disposition}"></span><span>${esc(dispoLabel(r.disposition))}</span></span>` : '<span class="muted">—</span>'}</td></tr>`).join('') || '<tr><td colspan="7"><div class="empty">Aucun appel sur cette période.</div></td></tr>'}</tbody>
    </table></div>`;
}

// =====================================================================
//  Page STATISTIQUES
// =====================================================================
function niceStep(v) { const raw = Math.max(1, v / 4); const p = Math.pow(10, Math.floor(Math.log10(raw))); for (const m of [1, 2, 5, 10]) if (m * p >= raw) return m * p; return 10 * p; }
function fillDays(perDay, from) {
  const map = new Map(perDay.map(d => [d.day, d]));
  const start = from ? new Date(from) : (perDay.length ? new Date(perDay[0].day + 'T00:00:00') : new Date());
  start.setHours(0, 0, 0, 0);
  const end = new Date(); end.setHours(0, 0, 0, 0);
  const out = [];
  for (let d = new Date(start); d <= end && out.length < 400; d.setDate(d.getDate() + 1)) {
    const k = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    out.push(map.get(k) || { day: k, appels: 0, conversations: 0, rdv: 0 });
  }
  return out;
}
function activityChart(days) {
  const W = 760, H = 260, L = 40, R = 10, Tp = 12, B = 30;
  const step = niceStep(Math.max(1, ...days.map(d => Math.max(d.conversations, d.rdv))));
  const max = step * 4;
  const iw = W - L - R, ih = H - Tp - B;
  const band = iw / days.length;
  const bw = Math.min(24, Math.max(3, (band - 6) / 2 - 1));
  const y = v => Tp + ih - (v / max) * ih;
  const col = (x, v, color) => { if (!v) return ''; const h = (v / max) * ih, r = Math.min(4, h, bw / 2); const top = Tp + ih - h; return `<path d="M${x},${Tp + ih} V${top + r} Q${x},${top} ${x + r},${top} H${x + bw - r} Q${x + bw},${top} ${x + bw},${top + r} V${Tp + ih} Z" fill="${color}"/>`; };
  const ticks = [0, 1, 2, 3, 4].map(t => t * step);
  const every = Math.ceil(days.length / 10);
  let g = `<g class="grid">${ticks.map(t => `<line x1="${L}" x2="${W - R}" y1="${y(t)}" y2="${y(t)}"/>`).join('')}</g>`;
  g += `<g>${ticks.map(t => `<text x="${L - 8}" y="${y(t) + 4}" text-anchor="end">${t}</text>`).join('')}</g><line class="base" x1="${L}" x2="${W - R}" y1="${Tp + ih}" y2="${Tp + ih}"/>`;
  days.forEach((d, i) => {
    const cx = L + band * i + band / 2;
    const x1 = cx - bw - 1, x2 = cx + 1;
    const dt = new Date(d.day + 'T00:00:00');
    const tip = `<b>${dt.getDate()} ${MONTHS[dt.getMonth()]}</b><br>Conversations : ${d.conversations}<br>RDV pris : ${d.rdv}<br>Appels : ${d.appels}`;
    g += col(x1, d.conversations, '#0075C2') + col(x2, d.rdv, '#2F6FB0');
    g += `<rect x="${L + band * i}" y="${Tp}" width="${band}" height="${ih}" fill="transparent" data-tip="${esc(tip)}"/>`;
    if (i % every === 0) g += `<text x="${cx}" y="${H - 8}" text-anchor="middle">${pad(dt.getDate())}/${pad(dt.getMonth() + 1)}</text>`;
  });
  return `<svg class="chart-svg" viewBox="0 0 ${W} ${H}" style="width:100%;height:auto" role="img" aria-label="Conversations et rendez-vous par jour">${g}</svg>
    <div class="legend"><span><i style="background:#0075C2"></i>Conversations</span><span><i style="background:#2F6FB0"></i>Rendez-vous pris</span></div>`;
}
function resultsChart(res) {
  const max = Math.max(1, ...Object.values(res));
  return DISPOS.map(([k, l]) => `<div class="hbar" data-tip="<b>${esc(l)}</b><br>${res[k] || 0} contact${res[k] > 1 ? 's' : ''}"><span>${esc(l)}</span><div class="track"><div class="fill" style="width:${((res[k] || 0) / max) * 100}%"></div></div><b>${res[k] || 0}</b></div>`).join('');
}
function heatmap(h) {
  const hours = Array.from({ length: 14 }, (_, i) => i + 8); // 8h → 21h
  let maxRate = 0;
  h.forEach(row => hours.forEach(hr => { const c = row[hr]; if (c.calls >= 5) maxRate = Math.max(maxRate, c.conv / c.calls); }));
  let out = `<div class="heat" style="grid-template-columns:40px repeat(${hours.length},1fr)"><span></span>${hours.map(x => `<span class="h">${x}h</span>`).join('')}`;
  h.forEach((row, di) => {
    out += `<span class="d">${DAYS[di]}</span>`;
    hours.forEach(hr => {
      const c = row[hr];
      const rate = c.calls ? c.conv / c.calls : 0;
      const a = c.calls ? 0.08 + 0.92 * (maxRate ? Math.min(1, rate / maxRate) : 0) : 0;
      out += `<span class="c" style="${c.calls ? `background:rgba(0,117,194,${a.toFixed(2)})` : ''}" data-tip="<b>${DAYS[di]} ${hr}h</b><br>${c.calls} appels · ${c.conv} conversations<br>Taux : ${c.calls ? pct(rate) : '—'}"></span>`;
    });
  });
  return out + `</div><div class="legend"><span>Taux de conversation :</span><span><i style="background:rgba(0,117,194,.12)"></i>faible</span><span><i style="background:rgba(0,117,194,.55)"></i>moyen</span><span><i style="background:#0075C2"></i>meilleur créneau</span><span class="muted">· case vide = aucun appel</span></div>`;
}
async function renderStats() {
  const { from, to } = periodRange(P.period);
  const s = await api('/api/stats?' + new URLSearchParams({ from, to, listId: P.listId, user: P.user }));
  const t = s.totals || {};
  const tile = (ic, label, v, extra = '', sub = '') => `<div class="card tile"><span class="ic">${ic}</span><div><div class="label">${label}</div><div class="v">${v}${extra}</div>${sub ? `<div class="tsub">${sub}</div>` : ''}</div></div>`;
  $('#view').innerHTML = `
    <div class="topbar"><h1 class="h1">Statistiques<span class="dot"></span></h1><div class="spacer"></div><a class="btn" href="/api/journal.csv">${I.download} Exporter</a></div>
    <div class="filters">${userSelect()}${listSelect()}${periodSeg()}<div class="spacer"></div>
      <div class="seg"><button class="${P.tab === 'dash' ? 'on' : ''}" onclick="P.tab='dash';refreshPage()">Dashboard</button><button class="${P.tab === 'heat' ? 'on' : ''}" onclick="P.tab='heat';refreshPage()">Heatmap</button></div></div>
    <div class="tiles">
      ${tile(I.phone, 'Appels totaux', fmtInt(t.appels))}
      ${tile(I.live, 'Connectés', fmtInt(t.connectes), '', `${pct(t.tauxConversation)} des appels`)}
      ${tile(I.thumb, 'Rendez-vous', fmtInt(t.rdv))}
      ${tile(I.clock, 'Temps d\'appel', fmtDur(t.tempsAppelSec))}
      ${tile(I.timer, 'Prospection', fmtDur(t.tempsProspectionSec), '', `${fmtInt(t.appelsParHeure)} appels/h`)}
      ${tile(I.euro, 'Coût estimé', (t.coutEstimeUSD || 0).toLocaleString('fr-FR', { minimumFractionDigits: 2 }), '<small>$</small>')}
    </div>
    ${P.tab === 'dash' ? `<div class="charts">
      <div class="card chart"><h3>Activité d'appels</h3><div class="sub">Conversations et rendez-vous pris par jour</div>${activityChart(fillDays(s.perDay || [], from))}</div>
      <div class="card chart"><h3>Résultats d'appels</h3><div class="sub">Résultats choisis sur la période</div>${resultsChart(s.results || {})}</div>
    </div>` : `<div class="card chart"><h3>Meilleurs créneaux</h3><div class="sub">Taux de conversation par jour et par heure (appels de la période)</div>${heatmap(s.heatmap || [])}</div>`}`;
}

// =====================================================================
//  Page AGENDA
// =====================================================================
const A = { weekStart: (() => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d; })() };
function shiftWeek(n) { if (n === 0) { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); A.weekStart = d; } else { A.weekStart = new Date(A.weekStart.getTime() + n * 7 * 86400000); } refreshPage(); }
async function renderAgenda() {
  const ws = A.weekStart, we = new Date(ws.getTime() + 7 * 86400000);
  const r = await api('/api/rdv?' + new URLSearchParams({ from: ws.toISOString(), to: we.toISOString(), user: P.user }));
  const items = r.items || [];
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const days = Array.from({ length: 7 }, (_, i) => new Date(ws.getTime() + i * 86400000));
  const label = `${ws.getDate()} ${MONTHS[ws.getMonth()]} – ${new Date(we - 1).getDate()} ${MONTHS[new Date(we - 1).getMonth()]} ${new Date(we - 1).getFullYear()}`;
  $('#view').innerHTML = `
    <div class="topbar"><h1 class="h1">Agenda<span class="dot"></span></h1><div class="vsep"></div>
      <button class="icon-btn sm" onclick="shiftWeek(-1)">${I.arrowL}</button><button class="btn sm" onclick="shiftWeek(0)">Cette semaine</button><button class="icon-btn sm" onclick="shiftWeek(1)">${I.arrowR}</button>
      <span style="font-weight:700">${label}</span><div class="spacer"></div>${userSelect()}<span class="count-pill"><b>${items.length}</b> RDV cette semaine</span></div>
    <div class="week">${days.map(d => {
      const list = items.filter(x => new Date(x.rdvAt).toDateString() === d.toDateString());
      return `<div class="card day ${d.getTime() === today.getTime() ? 'today' : ''}"><div class="dh"><span class="label">${DAYS[(d.getDay() + 6) % 7]}</span><span class="dn">${d.getDate()}</span></div>
        ${list.map(x => { const t = new Date(x.rdvAt); return `<div class="rdv" onclick="openDrawer(${x.id})"><div class="t">${pad(t.getHours())}:${pad(t.getMinutes())}</div><div class="n">${esc(x.name || '—')}</div><div class="c">${esc(x.company || '')}</div><div class="c phone">${esc(fmtPhone(x.phone))}</div>${ME.users.length > 1 && x.dispositionBy ? `<div class="c">par ${esc(x.dispositionBy)}</div>` : ''}</div>`; }).join('') || '<div class="muted" style="font-size:12px">—</div>'}
      </div>`;
    }).join('')}</div>
    ${(r.sansDate || []).length ? `<div class="card todo"><div class="label" style="margin-bottom:8px">RDV sans date à compléter (${r.sansDate.length})</div>
      ${r.sansDate.map(x => `<div class="menu-item" onclick="openDrawer(${x.id}, {askRdv:true})">${avatar(x)}<div class="grow"><div class="t">${esc(x.name || '—')}</div><div class="s">${esc(x.company || '')} · ${esc(fmtPhone(x.phone))}</div></div><span class="btn sm">${I.cal} Fixer la date</span></div>`).join('')}</div>` : ''}`;
}

// =====================================================================
//  Navigation & rendu
// =====================================================================
function setPage() {
  page = (location.hash || '#dialer').slice(1) || 'dialer';
  if (!['dialer', 'agenda', 'historique', 'stats'].includes(page)) page = 'dialer';
  $$('.side-nav a').forEach(a => a.classList.toggle('active', a.dataset.page === page));
  closeDrawer();
  if (page === 'dialer') { mountDialer(); refreshTable(true); } else refreshPage();
}
function refreshPage() {
  if (page === 'dialer') refreshTable(true);
  else if (page === 'historique') renderHistory();
  else if (page === 'stats') renderStats();
  else if (page === 'agenda') renderAgenda();
}
function renderAll() {
  $('#sideHeadset').className = 'side-dot' + (hsState === 'on' ? ' on' : '');
  $('#sideUser').textContent = ME.name || '';
  if (page === 'dialer') renderDialer();
}
window.addEventListener('hashchange', setPage);

// Raccourcis clavier
document.addEventListener('keydown', e => {
  if (e.target.matches('input, textarea, select')) { if (e.key === 'Enter' && e.target.id === 'qRdv') validateRdv(); return; }
  if (e.key === 'Escape') { closeDrawer(); openMenu = null; renderTopbar(); return; }
  if (page !== 'dialer') return;
  const k = e.key.toLowerCase();
  if (k === ' ') { e.preventDefault(); act.confirm(); }
  else if (k === 'r') act.voicemail();
  else if (k === 'h') act.hangup();
  else if (k === 'enter') validateRdv();
  else if (/^[1-5]$/.test(k) && qualifTarget()) choose(DISPOS[Number(k) - 1][0]);
});

// Import CSV
$('#csvFile').addEventListener('change', async e => {
  const file = e.target.files[0];
  if (!file) return;
  let text = await file.text();
  if (text.includes('�')) text = new TextDecoder('windows-1252').decode(await file.arrayBuffer());
  const r = await api('/api/lists/import?name=' + encodeURIComponent(file.name), { method: 'POST', headers: { 'Content-Type': 'text/csv' }, body: text });
  e.target.value = '';
  if (r.error) { toast('✗ ' + r.error, 7000); return; }
  toast(`✓ ${file.name} : ${fmtInt(r.added)} contacts importés · ${r.duplicates} doublons · ${r.invalid} numéros invalides (colonne « ${r.phoneColumn} »)${r.becameActive ? '' : ' — visible par toute l\'équipe ; l\'appel en cours continue sur l\'autre fichier'}`, 8000);
  T.limit = 100; T.q = ''; T.outcome = ''; T.disposition = '';
  if (r.listId) T.listId = r.listId;
  if (page !== 'dialer') location.hash = '#dialer'; else mountDialer();
  refreshTable(true);
});

// Flux temps réel
function listen() {
  const es = new EventSource('/api/events');
  es.addEventListener('state', e => {
    const prevList = S && S.settings.activeListId;
    S = JSON.parse(e.data);
    if (!agentCall && hsState === 'on') hsState = 'off';
    renderAll();
    // Rafraîchit le tableau quand les contacts changent (fin d'appel, qualification…)
    const sig = JSON.stringify([T.listId, S.lists.map(l => l.total + ':' + l.aAppeler), S.counts, S.batch && S.batch.id, S.batch && S.batch.lines.map(l => l.status + l.outcome), S.pendingDisposition && S.pendingDisposition.disposition]);
    if (sig !== tableSig || prevList !== S.settings.activeListId) { tableSig = sig; clearTimeout(listen._t); listen._t = setTimeout(() => refreshTable(true), prevList !== S.settings.activeListId ? 0 : 600); }
  });
  es.addEventListener('info', e => toast(JSON.parse(e.data).message, 7000));
  es.onerror = () => { fetch('/api/me').then(r => { if (r.status === 401) location.href = '/login'; }); };
  es.addEventListener('connected', () => { speakingMs = 0; });
  es.addEventListener('amd', () => toast('Messagerie détectée — coupée automatiquement', 1800));
}
api('/api/me').then(m => { if (!m.error) ME = m; renderAll(); setPage(); listen(); });
