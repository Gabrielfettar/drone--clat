'use strict';

// Détection automatique du rôle de chaque colonne d'un CSV importé.
// Deux signaux combinés : le nom de l'en-tête (découpé en mots) et le contenu réel des cellules.
// Le découpage en mots évite les faux positifs par sous-chaîne : "denomination" ne contient
// pas le mot "nom", alors que "dirigeante_nom" oui.

const { normalizeFrPhone } = require('./phone');

const clean = h => String(h || '')
  .toLowerCase()
  .normalize('NFD').replace(/[̀-ͯ]/g, '')
  .replace(/[^a-z0-9]+/g, ' ')
  .trim();

const words = h => clean(h).split(' ').filter(Boolean);

// Un mot au pluriel ou au féminin compte comme sa forme simple : prenoms -> prenom, dirigeante -> dirigeant
const stem = w => w
  .replace(/^(telephones|tels|phones|mobiles|portables)$/, m => m.slice(0, -1))
  .replace(/^prenoms$/, 'prenom')
  .replace(/^noms$/, 'nom')
  .replace(/^dirigeante?s?$/, 'dirigeant')
  .replace(/^gerante?s?$/, 'gerant')
  .replace(/^societes$/, 'societe')
  .replace(/^entreprises$/, 'entreprise');

// poids positifs par rôle ; un mot absent ne compte pas
const ROLES = {
  phone:     { telephone: 10, tel: 9, phone: 9, mobile: 10, portable: 10, gsm: 9, cell: 8, numero: 5, num: 3, ligne: 2 },
  email:     { email: 10, mail: 9, courriel: 9, adresse: 1 },
  firstname: { prenom: 10, firstname: 10, first: 5, given: 5 },
  lastname:  { nom: 8, lastname: 10, surname: 10, patronyme: 10, famille: 4, name: 3 },
  fullname:  { contact: 6, dirigeant: 7, gerant: 7, responsable: 6, interlocuteur: 7, president: 6, complet: 5, full: 5 },
  company:   { entreprise: 10, societe: 10, denomination: 10, company: 10, raison: 8, sociale: 4, organisation: 8, enseigne: 8, etablissement: 6, commercial: 3, employer: 6 },
  city:      { ville: 10, commune: 10, city: 10, localite: 8 },
  role:      { fonction: 10, poste: 9, role: 7, titre: 6, qualite: 5 },
};

// mots qui disqualifient une colonne pour un rôle donné
const PENALTIES = {
  phone:     { fax: -20, standard: -4, siret: -20, siren: -20, code: -6, postal: -20, date: -10 },
  lastname:  { commercial: -12, entreprise: -10, societe: -10, domaine: -8, fichier: -8, voie: -10, methode: -12 },
  firstname: { methode: -12 },
  company:   { dirigeant: -6, gerant: -6, contact: -4 },
  fullname:  { source: -10, role: -8, genre: -8, methode: -12 },
};

function headerScore(header, role) {
  const table = ROLES[role];
  const pen = PENALTIES[role] || {};
  let score = 0, hit = false;
  for (const raw of words(header)) {
    const w = stem(raw);
    if (table[w] !== undefined) { score += table[w]; hit = true; }
    if (pen[w] !== undefined) score += pen[w];
  }
  const ws = words(header).map(stem);
  // "nom commercial" / "nom de l'entreprise" : c'est la société, pas le patronyme
  if (role === 'company' && ws.includes('nom') && ws.some(w => ['commercial', 'entreprise', 'societe', 'enseigne'].includes(w))) { score += 4; hit = true; }
  // "last name" / "first name" en deux mots
  if (role === 'lastname' && ws.includes('last') && ws.includes('name')) { score += 12; hit = true; }
  if (role === 'firstname' && ws.includes('first') && ws.includes('name')) { score += 12; hit = true; }
  return hit ? score : 0;
}

// Proportion de cellules non vides qui ressemblent à ce que le rôle attend
function contentRatio(rows, idx, test) {
  let filled = 0, ok = 0;
  for (const r of rows) {
    const v = r[idx];
    if (v === undefined || String(v).trim() === '') continue;
    filled++;
    if (test(String(v).trim())) ok++;
  }
  return filled ? ok / filled : 0;
}

const isPhone = v => !!normalizeFrPhone(v);
const isEmail = v => /^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(v);
const isMobile = v => { const e = normalizeFrPhone(v); return !!e && /^\+33[67]/.test(e); };

/**
 * @param {string[]} headers  en-têtes du fichier
 * @param {string[][]} rows   lignes de données (hors en-tête)
 * @returns {{phone:number, firstname:number, lastname:number, fullname:number, company:number,
 *            email:number, city:number, role:number, candidates:object, scores:object}}
 *          index de colonne par rôle (-1 si absent)
 */
function detectColumns(headers, rows) {
  const sample = rows.slice(0, 300);
  const n = headers.length;
  const scores = {};

  for (const role of Object.keys(ROLES)) {
    scores[role] = headers.map((h, i) => {
      let s = headerScore(h, role);
      if (role === 'phone') {
        const ratio = contentRatio(sample, i, isPhone);
        // une colonne pleine de numéros valides est un téléphone même si l'en-tête est inconnu
        if (ratio >= 0.6) s += 10 + Math.round(ratio * 10);
        else if (ratio < 0.2) s = Math.min(s, 0);
        if (contentRatio(sample, i, isMobile) >= 0.6) s += 8; // on préfère le mobile au fixe
      } else if (role === 'email') {
        const ratio = contentRatio(sample, i, isEmail);
        if (ratio >= 0.6) s += 12; else if (ratio < 0.2) s = Math.min(s, 0);
      } else if (s > 0) {
        // une colonne de texte vide ou numérique n'est pas un nom
        const txt = contentRatio(sample, i, v => /[a-zà-ÿ]/i.test(v));
        if (txt < 0.3) s = 0;
      }
      return s;
    });
  }

  // Attribution : le meilleur score gagne, une colonne ne sert qu'à un seul rôle
  const taken = new Set();
  const order = ['phone', 'email', 'firstname', 'lastname', 'company', 'fullname', 'city', 'role'];
  const out = {};
  for (const role of order) {
    let best = -1, bestScore = 0;
    for (let i = 0; i < n; i++) {
      if (taken.has(i)) continue;
      if (scores[role][i] > bestScore) { bestScore = scores[role][i]; best = i; }
    }
    out[role] = best;
    if (best >= 0) taken.add(best);
  }
  out.scores = scores;
  out.headers = headers;
  return out;
}

// Nom affichable à partir du mapping détecté
function buildName(row, map) {
  const get = i => (i >= 0 && row[i] !== undefined ? String(row[i]).trim() : '');
  const first = get(map.firstname);
  const last = get(map.lastname);
  if (first || last) return [first, last].filter(Boolean).join(' ');
  return get(map.fullname);
}

module.exports = { detectColumns, buildName, clean, words, headerScore };
