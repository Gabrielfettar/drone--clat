/**
 * Catalogue des documents suivis par Drone Éclat (pur, sans base : testable).
 *
 * Chaque type dit à quoi il se rattache (entreprise, personne, drone, client, chantier),
 * s'il est attendu, s'il bloque un chantier quand il manque ou a expiré à la date du vol,
 * et sa durée de validité habituelle (pour proposer une date d'échéance).
 *
 * Prudence réglementaire : le catalogue liste ce qu'il faut tenir à jour, sans affirmer
 * qu'un document vaut agrément. Ne jamais écrire « certifié DGAC ». Les exigences exactes
 * (catégorie spécifique, scénario STS, autorisation de pulvérisation…) dépendent du drone
 * et de l'exploitation : l'administrateur peut ajouter tout document en « Autre ».
 */

export type DocScope = "COMPANY" | "PERSON" | "DRONE" | "CLIENT" | "INTERVENTION";

export type DocKind = {
  id: string;
  scope: DocScope;
  label: string;
  hint?: string;
  /** Attendu pour que le dossier soit complet. */
  required?: boolean;
  /** Manquant ou expiré à la date du chantier : le chantier est bloqué. */
  blocking?: boolean;
  /** Seulement pour les prestataires externes (scope PERSON). */
  contractorOnly?: boolean;
  /** Durée de validité habituelle, en mois (sert à proposer l'échéance). */
  validityMonths?: number;
  /** Peut être déposé par l'intéressé (pilote) ou le client depuis son espace. */
  selfUpload?: boolean;
  /** Montré par défaut au client / à l'équipe terrain. */
  defaultVisibleToClient?: boolean;
  defaultVisibleToTeam?: boolean;
};

export const SCOPE_LABELS: Record<DocScope, string> = {
  COMPANY: "Entreprise",
  PERSON: "Pilotes & prestataires",
  DRONE: "Drones",
  CLIENT: "Clients",
  INTERVENTION: "Chantiers",
};

export const DOC_KINDS: readonly DocKind[] = [
  // ─── Entreprise ───────────────────────────────────────────────────────────
  { id: "company.kbis", scope: "COMPANY", label: "Extrait Kbis (ou avis de situation INSEE)", hint: "Souvent demandé de moins de 3 mois par les clients pros.", required: true, validityMonths: 3 },
  { id: "company.urssaf", scope: "COMPANY", label: "Attestation de vigilance URSSAF", hint: "Valable 6 mois, demandée par les donneurs d'ordre dès 5 000 € HT.", required: true, validityMonths: 6 },
  { id: "company.fiscal", scope: "COMPANY", label: "Attestation de régularité fiscale", validityMonths: 12 },
  { id: "company.rc_pro", scope: "COMPANY", label: "Assurance responsabilité civile professionnelle", hint: "Attestation de l'année en cours, activité « nettoyage / traitement par drone » mentionnée.", required: true, blocking: true, validityMonths: 12, defaultVisibleToClient: true, defaultVisibleToTeam: true },
  { id: "company.rc_aerial", scope: "COMPANY", label: "Assurance responsabilité civile drones (exploitant)", hint: "Couvre les dommages causés par les drones en vol.", required: true, blocking: true, validityMonths: 12, defaultVisibleToTeam: true },
  { id: "company.decennale", scope: "COMPANY", label: "Assurance décennale", hint: "Si l'activité le demande (traitements, hydrofuge…) ou si un client l'exige.", validityMonths: 12, defaultVisibleToClient: true },
  { id: "company.uas_operator", scope: "COMPANY", label: "Enregistrement exploitant UAS (AlphaTango)", hint: "N° d'exploitant à reporter sur chaque drone.", required: true, blocking: true, defaultVisibleToTeam: true },
  { id: "company.ops_authorization", scope: "COMPANY", label: "Déclaration STS ou autorisation d'exploitation (catégorie spécifique)", hint: "Déclaration de scénario standard, PDRA ou autorisation SORA selon le drone et la zone.", required: true, blocking: true, defaultVisibleToTeam: true },
  { id: "company.manex", scope: "COMPANY", label: "Manuel d'exploitation (MANEX)", hint: "Procédures, limites météo, gestion des risques. À jour à chaque changement de flotte.", required: true, defaultVisibleToTeam: true },
  { id: "company.spraying", scope: "COMPANY", label: "Autorisation / dérogation de pulvérisation par drone", hint: "Si des produits sont pulvérisés depuis le drone : vérifier le cadre applicable à chaque produit.", defaultVisibleToTeam: true },
  { id: "company.duerp", scope: "COMPANY", label: "Document unique d'évaluation des risques (DUERP)", hint: "Obligatoire dès le premier salarié, mis à jour au moins une fois par an.", required: true, validityMonths: 12 },
  { id: "company.cgv", scope: "COMPANY", label: "Conditions générales de vente", defaultVisibleToClient: true },
  { id: "company.rgpd", scope: "COMPANY", label: "Registre des traitements (RGPD)" },
  { id: "company.vehicle", scope: "COMPANY", label: "Carte grise et assurance du véhicule d'intervention", validityMonths: 12, defaultVisibleToTeam: true },
  { id: "company.other", scope: "COMPANY", label: "Autre document de l'entreprise" },

  // ─── Pilotes & prestataires ───────────────────────────────────────────────
  { id: "person.id", scope: "PERSON", label: "Pièce d'identité", required: true, selfUpload: true },
  { id: "person.a1a3", scope: "PERSON", label: "Attestation de formation A1/A3 (télépilote)", hint: "Formation en ligne AlphaTango, valable 5 ans.", required: true, blocking: true, validityMonths: 60, selfUpload: true },
  { id: "person.a2", scope: "PERSON", label: "Certificat d'aptitude A2", validityMonths: 60, selfUpload: true },
  { id: "person.catt", scope: "PERSON", label: "Certificat théorique catégorie spécifique (STS / CATT)", hint: "Examen théorique requis pour voler en catégorie spécifique.", required: true, blocking: true, selfUpload: true },
  { id: "person.practical", scope: "PERSON", label: "Attestation de formation pratique (scénario STS)", hint: "Délivrée par l'organisme de formation, pour le scénario pratiqué.", required: true, blocking: true, selfUpload: true },
  { id: "person.certibiocide", scope: "PERSON", label: "Certibiocide", hint: "Pour appliquer des démoussants biocides professionnels. Valable 5 ans.", required: true, validityMonths: 60, selfUpload: true },
  { id: "person.driving", scope: "PERSON", label: "Permis de conduire", selfUpload: true },
  { id: "person.medical", scope: "PERSON", label: "Aptitude médicale (salariés)", validityMonths: 24, selfUpload: true },
  { id: "person.contract", scope: "PERSON", label: "Contrat de travail ou de sous-traitance signé", required: true },
  { id: "person.kbis", scope: "PERSON", label: "Kbis ou avis INSEE du prestataire", required: true, contractorOnly: true, validityMonths: 3, selfUpload: true },
  { id: "person.urssaf", scope: "PERSON", label: "Attestation de vigilance URSSAF du prestataire", hint: "À recueillir tous les 6 mois dès 5 000 € HT de prestations.", required: true, blocking: true, contractorOnly: true, validityMonths: 6, selfUpload: true },
  { id: "person.rc_pro", scope: "PERSON", label: "Assurance RC professionnelle du prestataire", required: true, blocking: true, contractorOnly: true, validityMonths: 12, selfUpload: true },
  { id: "person.other", scope: "PERSON", label: "Autre document", selfUpload: true },

  // ─── Drones ───────────────────────────────────────────────────────────────
  { id: "drone.registration", scope: "DRONE", label: "Enregistrement du drone (AlphaTango)", required: true, blocking: true, defaultVisibleToTeam: true },
  { id: "drone.remote_id", scope: "DRONE", label: "Signalement électronique / Remote ID", required: true, blocking: true, defaultVisibleToTeam: true },
  { id: "drone.class", scope: "DRONE", label: "Déclaration de conformité (marquage de classe C0 à C6)", defaultVisibleToTeam: true },
  { id: "drone.insurance", scope: "DRONE", label: "Attestation d'assurance du drone", hint: "Si le drone n'est pas couvert par le contrat flotte de l'entreprise.", validityMonths: 12, defaultVisibleToTeam: true },
  { id: "drone.maintenance", scope: "DRONE", label: "Dernière révision (carnet d'entretien)", hint: "Révision annuelle ou selon le constructeur.", required: true, blocking: true, validityMonths: 12, defaultVisibleToTeam: true },
  { id: "drone.manual", scope: "DRONE", label: "Manuel du constructeur", defaultVisibleToTeam: true },
  { id: "drone.invoice", scope: "DRONE", label: "Facture d'achat" },
  { id: "drone.other", scope: "DRONE", label: "Autre document du drone" },

  // ─── Clients ──────────────────────────────────────────────────────────────
  { id: "client.vat_attestation", scope: "CLIENT", label: "Attestation TVA à taux réduit (logement de plus de 2 ans)", hint: "À faire signer par le client quand le devis est à 10 %.", selfUpload: true, defaultVisibleToClient: true },
  { id: "client.owner_consent", scope: "CLIENT", label: "Accord du propriétaire, du syndic ou de la copropriété", selfUpload: true, defaultVisibleToClient: true },
  { id: "client.signed_quote", scope: "CLIENT", label: "Devis signé", selfUpload: true, defaultVisibleToClient: true },
  { id: "client.prevention_plan", scope: "CLIENT", label: "Plan de prévention / protocole de sécurité (site pro)", defaultVisibleToClient: true },
  { id: "client.reception", scope: "CLIENT", label: "Procès-verbal de fin de chantier signé", defaultVisibleToClient: true },
  { id: "client.invoice", scope: "CLIENT", label: "Facture", defaultVisibleToClient: true },
  { id: "client.photos", scope: "CLIENT", label: "Photos (avant / après)", selfUpload: true, defaultVisibleToClient: true },
  { id: "client.other", scope: "CLIENT", label: "Autre document", selfUpload: true, defaultVisibleToClient: true },

  // ─── Chantiers ────────────────────────────────────────────────────────────
  { id: "flight.zone_check", scope: "INTERVENTION", label: "Vérification de la zone de vol (Géoportail, NOTAM)", defaultVisibleToTeam: true },
  { id: "flight.prefecture", scope: "INTERVENTION", label: "Déclaration ou notification préalable du vol", hint: "Selon la zone (peuplée, proximité d'aérodrome) et le scénario.", defaultVisibleToTeam: true },
  { id: "flight.town_hall", scope: "INTERVENTION", label: "Accord de la mairie (voie publique, périmètre)", defaultVisibleToTeam: true },
  { id: "flight.risk", scope: "INTERVENTION", label: "Analyse de risques du chantier", defaultVisibleToTeam: true },
  { id: "flight.sds", scope: "INTERVENTION", label: "Fiche de données de sécurité des produits", defaultVisibleToTeam: true },
  { id: "flight.log", scope: "INTERVENTION", label: "Compte rendu de vol / carnet de vol", defaultVisibleToTeam: true },
  { id: "flight.other", scope: "INTERVENTION", label: "Autre document du chantier", defaultVisibleToTeam: true },
];

export function findKind(id: string): DocKind | undefined {
  return DOC_KINDS.find((k) => k.id === id);
}

export function kindsFor(scope: DocScope): DocKind[] {
  return DOC_KINDS.filter((k) => k.scope === scope);
}

/** Types attendus pour une cible : une personne prestataire a des pièces en plus. */
export function requiredKinds(scope: DocScope, ctx: { isContractor?: boolean } = {}): DocKind[] {
  return DOC_KINDS.filter((k) => k.scope === scope && k.required && (!k.contractorOnly || ctx.isContractor));
}

export function kindLabel(id: string) {
  return findKind(id)?.label ?? id;
}
