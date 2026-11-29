/**
 * Contexte métier Drone Éclat, partagé par les générations Claude (campagnes, réponses mail,
 * analyse des demandes entrantes). Ce sont des faits validés : n'y ajouter que du vérifié.
 */
export const BUSINESS = {
  name: "Drone Éclat",
  activity: "nettoyage de toitures, façades et bardages par drone",
  base: "Compiègne (Oise)",
  baseLat: 49.4179,
  baseLng: 2.8261,
  radiusKm: 200,
  website: process.env.NEXT_PUBLIC_SITE_URL || "https://drone-eclat-production.up.railway.app",
};

export const SERVICES = [
  "Démoussage / traitement de toiture",
  "Nettoyage de façade",
  "Entretien de bardage",
  "Nettoyage de panneaux solaires",
  "Inspection / rapport photo",
  "Autre demande",
] as const;

export const BUILDINGS = [
  "Maison individuelle",
  "Immeuble",
  "Bâtiment professionnel",
  "Bâtiment agricole",
  "Monument / bâtiment patrimonial",
  "Autre",
] as const;

export const MATERIALS = ["Tuile terre cuite", "Tuile béton", "Ardoise", "Fibrociment", "Bac acier", "Enduit / crépi", "Pierre", "Bardage métallique", "Bardage bois", "Je ne sais pas"] as const;

/** Bloc système pour Claude : ce que l'entreprise fait, et ce qu'il ne faut jamais promettre. */
export function businessContext() {
  return `Entreprise : ${BUSINESS.name}, ${BUSINESS.activity}. Base : ${BUSINESS.base}, intervention dans un rayon d'environ ${BUSINESS.radiusKm} km (Hauts-de-France, Île-de-France nord, Champagne). Clients : particuliers (maisons), syndics et bailleurs, entreprises, exploitations agricoles, collectivités et bâtiments patrimoniaux.
Prestations : ${SERVICES.join(", ")}. Le drone évite échafaudage et nacelle, limite le piétinement des toitures et réduit le temps d'immobilisation. Devis gratuit sur photos ou visite.
Règles strictes : n'invente ni prix, ni avis clients, ni références, ni chiffres, ni certification (ne jamais écrire « certifié DGAC »). Ne qualifie jamais un produit antimousse d'« écologique », « naturel » ou « respectueux de l'environnement » (règlement UE 528/2012, art. 72). Le traitement biocide se décide au cas par cas. La TVA à 10 % ne s'applique qu'aux logements de plus de deux ans : ne la promets pas sans le préciser.`;
}
