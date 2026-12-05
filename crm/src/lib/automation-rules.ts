/**
 * Registre des automatisations du CRM (pur, sans base : testable).
 * Chaque règle a un interrupteur dans /automations, sauf celles marquées `locked`
 * (indispensables à la sécurité des envois).
 * - kind "event" : se déclenche sur une action (devis envoyé, chantier réalisé…) ;
 *   chaque exécution est notée dans le journal (action « automation.run »).
 * - kind "scheduled" : étape du cycle automatique toutes les 10 minutes
 *   (src/lib/scheduler.ts) ; `step` = nom de l'étape dans le résultat du cycle.
 */

export type AutomationKind = "event" | "scheduled";

export type AutomationRule = {
  id: string;
  group: string;
  kind: AutomationKind;
  when: string;
  then: string;
  href: string;
  where: string;
  step?: string;
  locked?: string;
  note?: string;
};

export const AUTOMATION_RULES: readonly AutomationRule[] = [
  // Prospects
  { id: "meta.leads", group: "Prospects", kind: "event", when: "Quelqu'un remplit un formulaire instantané Meta (Facebook, Instagram)", then: "Fiche prospect « Publicité Meta » créée avec la campagne et l'annonce, plus la tâche de rappel", href: "/leads", where: "Prospects & clients", locked: "Indispensable : sans elle, les prospects des publicités Meta seraient perdus.", note: "Les demandes envoyées depuis le site après un clic sur une pub Meta arrivent aussi avec la source « Publicité Meta »." },
  { id: "lead.inbound_task", group: "Prospects", kind: "event", when: "Une nouvelle demande arrive (site, e-mail)", then: "Tâche « Rappeler et chiffrer » sous 24 h pour le responsable", href: "/tasks", where: "Tâches", note: "La fiche prospect est toujours créée, même si cette règle est coupée." },
  { id: "sched.websiteLeads", group: "Prospects", kind: "scheduled", step: "websiteLeads", when: "Toutes les 10 min", then: "Relit le Google Sheet des demandes du site et crée les fiches manquantes (secours du formulaire)", href: "/leads", where: "Prospects & clients" },
  { id: "sched.inboundEmails", group: "Prospects", kind: "scheduled", step: "inboundEmails", when: "Toutes les 10 min", then: "Transforme les e-mails de demande reçus en fiches prospects", href: "/leads", where: "Prospects & clients" },
  { id: "sched.roofEstimates", group: "Prospects", kind: "scheduled", step: "roofEstimates", when: "Toutes les 10 min", then: "Calcule la surface du toit et le coût de revient des prospects qui ont une adresse (IGN, Google en option)", href: "/leads", where: "Fiche prospect → Toiture et coût de revient", note: "Usage interne : le client ne reçoit aucun prix. Le bouton « Recalculer » de la fiche marche même si la règle est coupée." },
  { id: "sched.dealValues", group: "Prospects", kind: "scheduled", step: "dealValues", when: "Toutes les 10 min", then: "Donne un montant aux opportunités à 0 € dès que la surface et les tarifs sont connus", href: "/pipeline", where: "Pipeline" },

  // Devis
  { id: "quote.sent_pipeline", group: "Devis", kind: "event", when: "Un devis est envoyé", then: "L'opportunité passe à « Devis envoyé » avec le montant du devis", href: "/pipeline", where: "Pipeline" },
  { id: "quote.sent_followup_task", group: "Devis", kind: "event", when: "Un devis est envoyé", then: "Tâche « Relancer le devis » dans 5 jours", href: "/tasks", where: "Tâches" },
  { id: "quote.accept_intervention", group: "Devis", kind: "event", when: "Un devis est accepté", then: "Le chantier est créé « à planifier » (montant, adresse, prestations)", href: "/interventions", where: "Chantiers", note: "Coupée : l'opportunité passe quand même à « Signé », et le bouton « Créer le chantier » reste sur le devis." },
  { id: "quote.accept_plan_task", group: "Devis", kind: "event", when: "Un devis est accepté", then: "Tâche « Planifier le chantier » pour le lendemain", href: "/tasks", where: "Tâches" },

  // Chantiers
  { id: "intervention.calendar", group: "Chantiers", kind: "event", when: "Un chantier est planifié ou déplacé", then: "Événement dans Google Agenda, pilote et équipe invités", href: "/interventions", where: "Chantiers", note: "Coupée : les événements déjà créés restent dans l'agenda." },
  { id: "intervention.done_review", group: "Chantiers", kind: "event", when: "Un chantier passe à « réalisé »", then: "Tâche « Envoyer le rapport et demander un avis » à 3 jours (boutons sur la fiche du chantier) et rappel d'entretien dans environ 2 ans", href: "/tasks", where: "Tâches" },

  // Conformité
  { id: "sched.compliance", group: "Conformité", kind: "scheduled", step: "compliance", when: "Toutes les 10 min", then: "Tâche « À renouveler » 30 jours avant l'échéance d'une assurance, d'un brevet, d'une révision de drone…, puis « Document expiré » le jour venu", href: "/conformite", where: "Conformité", note: "Les tâches vont au secrétariat (sinon à l'administrateur). Une seule alerte par niveau et par document." },
  { id: "client.message_task", group: "Conformité", kind: "event", when: "Un client écrit ou dépose un document depuis son espace", then: "Tâche « Répondre au client » ou « Vérifier le document » pour le responsable de la fiche", href: "/tasks", where: "Tâches", note: "Coupée : le message et le document restent visibles sur la fiche." },

  // E-mails
  { id: "sched.inbox", group: "E-mails", kind: "scheduled", step: "inbox", when: "Toutes les 10 min", then: "Relève les boîtes mail connectées et repère les réponses", href: "/inbox", where: "Boîte de réception", locked: "Indispensable : sans elle, une personne qui a répondu pourrait recevoir une relance." },
  { id: "sched.leadFollowUps", group: "E-mails", kind: "scheduled", step: "leadFollowUps", when: "À l'heure choisie", then: "Envoie les relances que vous avez programmées et validées sur les fiches", href: "/leads", where: "Fiches prospects" },
  { id: "sched.campaigns", group: "E-mails", kind: "scheduled", step: "campaignsProcessed", when: "Toutes les 10 min", then: "Envoie les e-mails des campagnes actives", href: "/sequences", where: "Campagnes email", note: "Interrupteur général ; chaque campagne a aussi sa propre pause." },
  { id: "sched.warmup", group: "E-mails", kind: "scheduled", step: "warmup", when: "Toutes les 10 min", then: "Préchauffe les boîtes mail d'envoi (réputation)", href: "/settings/outreach", where: "Boîtes mail" },

  // Outils
  { id: "sched.driveArchive", group: "Outils", kind: "scheduled", step: "driveArchive", when: "Toutes les 10 min", then: "Archive les enregistrements d'appels dans Google Drive", href: "/calls", where: "Appels" },
  { id: "sched.linkedin", group: "Outils", kind: "scheduled", step: "linkedin", when: "Toutes les 10 min", then: "Complète les fiches avec les profils LinkedIn trouvés", href: "/leads", where: "Prospects & clients" },
];

export type AutomationId = string;

export function findRule(id: string) {
  return AUTOMATION_RULES.find((r) => r.id === id);
}

/** Nouvelle liste des règles coupées après un changement d'interrupteur. */
export function applyToggle(disabled: readonly string[], id: string, enabled: boolean): { ok: true; disabled: string[] } | { ok: false; error: string } {
  const rule = findRule(id);
  if (!rule) return { ok: false, error: "Automatisation inconnue" };
  if (rule.locked && !enabled) return { ok: false, error: rule.locked };
  const set = new Set(disabled.filter((d) => findRule(d)));
  if (enabled) set.delete(id);
  else set.add(id);
  return { ok: true, disabled: [...set].sort() };
}

/** Une règle est active sauf si elle est dans la liste des règles coupées (les règles verrouillées le sont toujours). */
export function ruleEnabled(disabled: readonly string[], id: string) {
  const rule = findRule(id);
  if (!rule) return true;
  if (rule.locked) return true;
  return !disabled.includes(id);
}

/** Résumé lisible du résultat d'une étape du cycle (SchedulerLease.lastResult[step]). */
export function describeStepResult(v: unknown): { tone: "ok" | "off" | "error" | "idle"; text: string } {
  if (v === undefined || v === null) return { tone: "idle", text: "Pas encore exécutée" };
  if (typeof v !== "object") return { tone: "ok", text: String(v) };
  const o = v as Record<string, unknown>;
  if (o.disabled) return { tone: "off", text: "Coupée" };
  if (typeof o.error === "string") return { tone: "error", text: `Erreur : ${o.error.slice(0, 140)}` };
  const parts = Object.entries(o)
    .filter(([, x]) => typeof x === "number" || typeof x === "boolean" || typeof x === "string")
    .slice(0, 4)
    .map(([k, x]) => `${k} : ${x}`);
  return { tone: "ok", text: parts.length ? parts.join(" · ") : "OK" };
}
