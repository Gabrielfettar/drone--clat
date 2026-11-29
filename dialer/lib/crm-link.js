'use strict';
// Lien avec le CRM Drone Éclat : événements d'appels vers le CRM, et réception de lots de leads.
// Chaque requête est signée : HMAC-SHA256 de `${timestamp}.${corps}` avec CRM_LINK_SECRET.
const crypto = require('crypto');

const TOLERANCE_MS = 5 * 60 * 1000;
const secret = () => process.env.CRM_LINK_SECRET || '';
const crmUrl = () => (process.env.CRM_URL || '').replace(/\/+$/, '');

const enabled = () => Boolean(secret() && crmUrl());

function sign(timestamp, body) {
  return crypto.createHmac('sha256', secret()).update(`${timestamp}.${body}`).digest('hex');
}

function verify(timestamp, body, signature) {
  if (!secret() || !timestamp || !signature) return false;
  const ts = Number(timestamp);
  if (!Number.isFinite(ts) || Math.abs(Date.now() - ts) > TOLERANCE_MS) return false;
  const a = Buffer.from(sign(timestamp, body), 'utf8');
  const b = Buffer.from(String(signature), 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

// Envoi au CRM avec quelques tentatives. Si le CRM reste injoignable, l'événement est journalisé.
async function send(type, payload, log = console) {
  if (!enabled()) return false;
  const body = JSON.stringify({ type, eventId: crypto.randomUUID(), at: new Date().toISOString(), ...payload });
  for (let attempt = 1; attempt <= 4; attempt++) {
    const timestamp = String(Date.now());
    try {
      const res = await fetch(`${crmUrl()}/api/dialer/webhook`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-crm-timestamp': timestamp, 'x-crm-signature': sign(timestamp, body) },
        body,
        signal: AbortSignal.timeout(10000),
      });
      if (res.ok) return true;
      if (res.status < 500 && res.status !== 429) break; // erreur définitive (ex. signature refusée)
    } catch (_) { /* réseau : on réessaie */ }
    await new Promise(r => setTimeout(r, 2000 * attempt));
  }
  log.error(`[crm] événement ${type} non remis au CRM : ${body.slice(0, 200)}`);
  return false;
}

module.exports = { enabled, sign, verify, send };
