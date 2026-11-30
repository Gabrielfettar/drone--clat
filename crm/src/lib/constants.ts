import type { LeadStatus, DealStage, ClientType, CampaignStatus, CallOutcome, TaskStatus, TaskPriority, AcquisitionSource, InterventionStatus } from "@prisma/client";

export const APP = {
  name: "Drone Éclat",
  fullName: "Drone Éclat",
  product: "CRM commercial",
  description: "Suivi des demandes, devis et chantiers de nettoyage par drone",
};

export const LEAD_STATUS_META: Record<LeadStatus, { label: string; color: string; dot: string }> = {
  NEW:          { label: "Nouveau",         color: "bg-sky-500/15 text-sky-700 ring-1 ring-sky-500/30",       dot: "bg-sky-400" },
  CONTACTED:    { label: "Contacté",        color: "bg-indigo-500/15 text-indigo-700 ring-1 ring-indigo-500/30", dot: "bg-indigo-400" },
  REPLIED:      { label: "A répondu",       color: "bg-violet-500/15 text-violet-700 ring-1 ring-violet-500/30", dot: "bg-violet-400" },
  INTERESTED:   { label: "Intéressé",       color: "bg-emerald-500/15 text-emerald-700 ring-1 ring-emerald-500/30", dot: "bg-emerald-400" },
  BOOKED_CALL:  { label: "Visite prévue",   color: "bg-cyan-500/15 text-cyan-700 ring-1 ring-cyan-500/30",     dot: "bg-cyan-400" },
  NEGOTIATION:  { label: "Devis en cours",  color: "bg-gold-500/15 text-gold-600 ring-1 ring-gold-500/30",     dot: "bg-gold-400" },
  WON:          { label: "Client",          color: "bg-emerald-500/20 text-emerald-700 ring-1 ring-emerald-500/40", dot: "bg-emerald-300" },
  LOST:         { label: "Perdu",           color: "bg-rose-500/15 text-rose-700 ring-1 ring-rose-500/30",     dot: "bg-rose-400" },
  INACTIVE:     { label: "Inactif",         color: "bg-zinc-500/15 text-zinc-500 ring-1 ring-zinc-500/30",     dot: "bg-zinc-400" },
};

export const LEAD_STATUSES: LeadStatus[] = [
  "NEW", "CONTACTED", "REPLIED", "INTERESTED", "BOOKED_CALL", "NEGOTIATION", "WON", "LOST", "INACTIVE",
];

export const DEAL_STAGE_META: Record<DealStage, { label: string; color: string; accent: string }> = {
  DISCOVERY:   { label: "Demande reçue",  color: "from-sky-500/20 to-sky-500/0",       accent: "border-sky-500/30" },
  QUALIFIED:   { label: "Étude / visite", color: "from-indigo-500/20 to-indigo-500/0", accent: "border-indigo-500/30" },
  PROPOSAL:    { label: "Devis envoyé",   color: "from-violet-500/20 to-violet-500/0", accent: "border-violet-500/30" },
  NEGOTIATION: { label: "Relance",        color: "from-gold-500/20 to-gold-500/0",     accent: "border-gold-500/30" },
  WON:         { label: "Signé",          color: "from-emerald-500/20 to-emerald-500/0", accent: "border-emerald-500/30" },
  LOST:        { label: "Perdu",          color: "from-rose-500/20 to-rose-500/0",     accent: "border-rose-500/30" },
};
export const DEAL_STAGES: DealStage[] = ["DISCOVERY", "QUALIFIED", "PROPOSAL", "NEGOTIATION", "WON", "LOST"];
export const PIPELINE_STAGES: DealStage[] = ["DISCOVERY", "QUALIFIED", "PROPOSAL", "NEGOTIATION", "WON", "LOST"];

export const CLIENT_TYPE_META: Record<ClientType, { label: string }> = {
  PARTICULIER:  { label: "Particulier" },
  ENTREPRISE:   { label: "Entreprise" },
  SYNDIC_COPRO: { label: "Syndic / copropriété" },
  BAILLEUR:     { label: "Bailleur" },
  COLLECTIVITE: { label: "Collectivité" },
  AGRICOLE:     { label: "Agricole" },
  PATRIMOINE:   { label: "Patrimoine / monument" },
  PARTENAIRE:   { label: "Partenaire (apporteur)" },
  AUTRE:        { label: "Autre" },
};
export const CLIENT_TYPES = Object.keys(CLIENT_TYPE_META) as ClientType[];

export const ACQUISITION_SOURCE_META: Record<AcquisitionSource, { label: string }> = {
  COMPANY_DATABASE: { label: "Base entreprises" },
  LINKEDIN:      { label: "LinkedIn" },
  COLD_OUTREACH: { label: "Prospection" },
  REFERRAL:      { label: "Recommandation" },
  WEBSITE:       { label: "Site web (devis)" },
  EVENT:         { label: "Salon / événement" },
  PARTNER:       { label: "Partenaire" },
  INBOUND:       { label: "Email entrant" },
  IMPORT:        { label: "Import" },
  MANUAL:        { label: "Saisie manuelle" },
  DIALER:        { label: "Dialer" },
  PHONE_INBOUND: { label: "Appel entrant" },
  FLYER:         { label: "Flyer / courrier" },
  GOOGLE:        { label: "Google (fiche, annonces)" },
  META_ADS:      { label: "Publicité Meta (Facebook, Instagram)" },
  OTHER:         { label: "Autre" },
};

export const ACQUISITION_SOURCES: AcquisitionSource[] = [
  "WEBSITE", "META_ADS", "PHONE_INBOUND", "REFERRAL", "GOOGLE", "FLYER", "PARTNER", "DIALER", "COLD_OUTREACH",
  "COMPANY_DATABASE", "LINKEDIN", "EVENT", "INBOUND", "IMPORT", "MANUAL", "OTHER",
];

export const INTERVENTION_STATUS_META: Record<InterventionStatus, { label: string; color: string }> = {
  TO_SCHEDULE:  { label: "À planifier",     color: "bg-amber-500/15 text-amber-700 ring-1 ring-amber-500/30" },
  SCHEDULED:    { label: "Planifié",        color: "bg-sky-500/15 text-sky-700 ring-1 ring-sky-500/30" },
  WEATHER_HOLD: { label: "Reporté (météo)", color: "bg-indigo-500/15 text-indigo-700 ring-1 ring-indigo-500/30" },
  IN_PROGRESS:  { label: "En cours",        color: "bg-cyan-500/15 text-cyan-700 ring-1 ring-cyan-500/30" },
  DONE:         { label: "Réalisé",         color: "bg-emerald-500/15 text-emerald-700 ring-1 ring-emerald-500/30" },
  INVOICED:     { label: "Facturé",         color: "bg-violet-500/15 text-violet-700 ring-1 ring-violet-500/30" },
  PAID:         { label: "Payé",            color: "bg-emerald-500/20 text-emerald-800 ring-1 ring-emerald-500/40" },
  CANCELED:     { label: "Annulé",          color: "bg-rose-500/15 text-rose-700 ring-1 ring-rose-500/30" },
};
export const INTERVENTION_STATUSES = Object.keys(INTERVENTION_STATUS_META) as InterventionStatus[];

export const CAMPAIGN_STATUS_META: Record<CampaignStatus, { label: string; color: string }> = {
  DRAFT:     { label: "Brouillon", color: "bg-zinc-500/15 text-zinc-500 ring-1 ring-zinc-500/30" },
  SCHEDULED: { label: "Planifiée", color: "bg-sky-500/15 text-sky-700 ring-1 ring-sky-500/30" },
  RUNNING:   { label: "En cours",  color: "bg-emerald-500/15 text-emerald-700 ring-1 ring-emerald-500/30" },
  PAUSED:    { label: "En pause",  color: "bg-amber-500/15 text-amber-700 ring-1 ring-amber-500/30" },
  COMPLETED: { label: "Terminée",  color: "bg-gold-500/15 text-gold-600 ring-1 ring-gold-500/30" },
  ARCHIVED:  { label: "Archivée",  color: "bg-zinc-500/10 text-zinc-400 ring-1 ring-zinc-500/20" },
};

export const CALL_OUTCOME_META: Record<CallOutcome, { label: string; color: string }> = {
  CONNECTED:          { label: "Joint",              color: "text-emerald-700" },
  VOICEMAIL:          { label: "Messagerie",         color: "text-indigo-700" },
  NO_ANSWER:          { label: "Pas de réponse",     color: "text-zinc-500" },
  BUSY:               { label: "Occupé",             color: "text-amber-700" },
  WRONG_NUMBER:       { label: "Faux numéro",        color: "text-rose-700" },
  NOT_INTERESTED:     { label: "Pas intéressé",      color: "text-rose-700" },
  INTERESTED:         { label: "Intéressé",          color: "text-emerald-700" },
  CALLBACK_SCHEDULED: { label: "À rappeler",         color: "text-sky-700" },
  MEETING_BOOKED:     { label: "Visite / RDV pris",  color: "text-gold-600" },
};

export const TASK_PRIORITY_META: Record<TaskPriority, { label: string; color: string }> = {
  LOW:    { label: "Basse",   color: "bg-zinc-500/15 text-zinc-500 ring-1 ring-zinc-500/30" },
  MEDIUM: { label: "Normale", color: "bg-sky-500/15 text-sky-700 ring-1 ring-sky-500/30" },
  HIGH:   { label: "Haute",   color: "bg-amber-500/15 text-amber-700 ring-1 ring-amber-500/30" },
  URGENT: { label: "Urgente", color: "bg-rose-500/15 text-rose-700 ring-1 ring-rose-500/30" },
};

export const TASK_STATUS_META: Record<TaskStatus, { label: string; color: string }> = {
  TODO:        { label: "À faire",  color: "bg-zinc-500/15 text-zinc-500 ring-1 ring-zinc-500/30" },
  IN_PROGRESS: { label: "En cours", color: "bg-sky-500/15 text-sky-700 ring-1 ring-sky-500/30" },
  DONE:        { label: "Fait",     color: "bg-emerald-500/15 text-emerald-700 ring-1 ring-emerald-500/30" },
  CANCELED:    { label: "Annulé",   color: "bg-rose-500/15 text-rose-700 ring-1 ring-rose-500/30" },
};

/** Secteurs des clients professionnels (champ « specialty » des fiches, gardé pour les campagnes). */
export const MEDICAL_SPECIALTIES = [
  "Syndic / gestion de copropriété",
  "Bailleur social",
  "Agence immobilière",
  "Collectivité / mairie",
  "Industrie / logistique",
  "Commerce",
  "Agriculture",
  "Patrimoine / monuments",
  "Couvreur / BTP (partenaire)",
  "Diagnostiqueur",
  "Hôtellerie / tourisme",
  "Santé / médico-social",
  "Enseignement",
  "Autre",
];

export const FRENCH_REGIONS = [
  "Hauts-de-France",
  "Île-de-France",
  "Auvergne-Rhône-Alpes",
  "Nouvelle-Aquitaine",
  "Occitanie",
  "Grand Est",
  "Provence-Alpes-Côte d'Azur",
  "Bretagne",
  "Normandie",
  "Pays de la Loire",
  "Bourgogne-Franche-Comté",
  "Centre-Val de Loire",
  "Corse",
];
