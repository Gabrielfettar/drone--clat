/**
 * Human guidance typed right before a Claude generation (email, questionnaire,
 * program, LinkedIn messages…). Optional — empty means "let Claude decide".
 * Appended at the END of the user prompt so it is the freshest instruction.
 */
// ~12k tokens: room for long notes, pasted emails or meeting minutes, while
// leaving the CRM context its share of the window (see claudeJson auto-trim).
export const GUIDANCE_MAX = 50_000;

export function guidanceBlock(text?: string | null) {
  const t = text?.trim();
  if (!t) return "";
  return `\n\n## CONSIGNES DE L'UTILISATEUR POUR CETTE GÉNÉRATION
Données à l'instant, juste avant de lancer la génération : c'est la décision humaine du moment. Elles PRIMENT sur tes règles par défaut et sur tes propres déductions (ton, contenu, angle, documents, prix, créneaux, destinataires…). Seule limite : n'invente ni fait ni document pour les satisfaire — si une consigne est impossible, applique le reste et signale-le.
${t.slice(0, GUIDANCE_MAX)}`;
}
