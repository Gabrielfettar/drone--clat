'use strict';

// Normalise un numéro français vers le format international +33XXXXXXXXX.
// Retourne null si le numéro n'est pas exploitable (ou étranger : non géré en V1).
function normalizeFrPhone(raw) {
  if (raw === null || raw === undefined) return null;
  let s = String(raw).trim();
  if (!s) return null;
  // Excel : 6.12345678E+08
  if (/^\d+([.,]\d+)?e\+\d+$/i.test(s)) s = String(Math.round(Number(s.replace(',', '.'))));
  const plus = s.startsWith('+');
  let d = s.replace(/\D/g, '');
  if (!d) return null;

  let national;
  if (plus || d.startsWith('00')) {
    if (d.startsWith('00')) d = d.slice(2);
    if (!d.startsWith('33')) return null; // étranger
    national = d.slice(2);
    if (national.length === 10 && national.startsWith('0')) national = national.slice(1); // +33 (0)6...
    national = '0' + national;
  } else if (d.startsWith('33') && (d.length === 11 || d.length === 12)) {
    national = d.slice(2);
    if (national.length === 10 && national.startsWith('0')) national = national.slice(1);
    national = '0' + national;
  } else if (d.length === 9) {
    national = '0' + d; // zéro perdu par Excel
  } else {
    national = d;
  }
  if (!/^0[1-79]\d{8}$/.test(national)) return null;
  return '+33' + national.slice(1);
}

function displayFr(e164) {
  if (!e164 || !e164.startsWith('+33')) return e164 || '';
  return ('0' + e164.slice(3)).replace(/(\d{2})(?=\d)/g, '$1 ');
}

function isMobile(e164) {
  return /^\+33[67]/.test(e164 || '');
}

module.exports = { normalizeFrPhone, displayFr, isMobile };
