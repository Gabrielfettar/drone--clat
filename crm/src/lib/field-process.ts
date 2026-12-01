/**
 * Process d’intervention des équipes terrain : produits Dalep et calcul des dosages.
 * Chiffres tirés des fiches techniques officielles Dalep (dalep.net, v. 30/09/2024) :
 * - DALEP 2100 (bidon vert) : 1 L de concentré + 7 L d'eau = 8 L de mélange ; 0,5 L de mélange par m² ;
 *   support sec ; 2 h sans pluie ; ne pas rincer ; pas par gel.
 * - Hydrofuge D21 (bidon bleu) : prêt à l'emploi, ne pas diluer ; 0,2 L par m² ; support sec
 *   (environ 24 h après un traitement fongicide) ; séchage 6 h ; 24 h avant intempéries.
 * Fonctions pures, testées dans field-process.test.ts.
 */

export const DALEP_VERT = {
  name: "Dalep 2100",
  nickname: "Dalep vert",
  role: "Antimousse (tue mousses, lichens, algues)",
  waterPerLitre: 7, // litres d'eau pour 1 L de concentré
  mixPerM2: 0.5, // litres de mélange par m²
  rainFreeHours: 2,
} as const;

export const DALEP_BLEU = {
  name: "Hydrofuge D21",
  nickname: "Dalep bleu",
  role: "Hydrofuge (imperméabilise, protège plus longtemps)",
  litresPerM2: 0.2, // prêt à l'emploi
  dryingHours: 6,
  weatherFreeHours: 24,
} as const;

/** Arrondi au demi-litre supérieur (on ne prépare jamais trop juste). */
export const ceilHalf = (n: number) => Math.ceil(n * 2 - 1e-9) / 2;

export type SurfacePlan = {
  surfaceM2: number;
  vert: { concentrateL: number; waterL: number; mixL: number; cans5L: number };
  bleu: { litres: number; cans5L: number };
};

/** Quantités pour une surface donnée (m²). Surface invalide → null. */
export function planForSurface(surfaceM2: number): SurfacePlan | null {
  if (!Number.isFinite(surfaceM2) || surfaceM2 <= 0 || surfaceM2 > 100_000) return null;
  const mix = surfaceM2 * DALEP_VERT.mixPerM2;
  const concentrate = mix / (1 + DALEP_VERT.waterPerLitre);
  const concentrateL = ceilHalf(concentrate);
  const waterL = concentrateL * DALEP_VERT.waterPerLitre;
  const bleuL = ceilHalf(surfaceM2 * DALEP_BLEU.litresPerM2);
  return {
    surfaceM2,
    vert: { concentrateL, waterL, mixL: concentrateL + waterL, cans5L: Math.ceil(concentrateL / 5) },
    bleu: { litres: bleuL, cans5L: Math.ceil(bleuL / 5) },
  };
}

/** Remplir une cuve de `tankL` litres de mélange vert : combien de concentré et d'eau. */
export function planForTank(tankL: number): { concentrateL: number; waterL: number; coversM2: number } | null {
  if (!Number.isFinite(tankL) || tankL <= 0 || tankL > 10_000) return null;
  const concentrateL = Math.round((tankL / (1 + DALEP_VERT.waterPerLitre)) * 100) / 100;
  const waterL = Math.round((tankL - concentrateL) * 100) / 100;
  return { concentrateL, waterL, coversM2: Math.floor(tankL / DALEP_VERT.mixPerM2) };
}

/** Format français : 2,5 L ; 12 L. */
export const litres = (n: number) => `${n.toLocaleString("fr-FR", { maximumFractionDigits: 2 })} L`;

/** Les règles à ne jamais enfreindre sur un chantier. */
export const RULES = [
  "Je ne surdose jamais.",
  "Je ne rince jamais après le Dalep vert.",
  "Je ne traite pas sous la pluie, sur un toit mouillé ou par gel.",
  "Je ne pulvérise jamais sur les plantes, les vitres, le métal ou le plastique.",
  "Je ne fais pas voler le drone si l’autorisation ou la météo n’est pas bonne.",
  "Au moindre doute : je ne décolle pas, j’appelle le responsable.",
];

/** SMS « je suis en route » envoyé au client avant de partir. */
export const departureSms = (clientFirstName?: string | null) =>
  `Bonjour${clientFirstName ? ` ${clientFirstName}` : ""}, ici l’équipe Drone Éclat. Nous sommes en route pour le nettoyage de votre toiture, arrivée prévue vers [heure]. Pensez à déplacer les voitures et à fermer les fenêtres. À tout de suite !`;
