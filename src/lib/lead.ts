import { z } from 'zod';

/** Schéma partagé client / serveur de la demande d'étude. */
export const BUILDINGS = ['Maison individuelle', 'Immeuble', 'Bâtiment professionnel', 'Bâtiment agricole', 'Monument / bâtiment patrimonial', 'Autre'] as const;
export const SERVICES = ['Démoussage / traitement de toiture', 'Nettoyage de façade', 'Entretien de bardage', 'Autre demande'] as const;
export const MATERIALS = ['Tuile terre cuite', 'Tuile béton', 'Ardoise', 'Fibrociment', 'Bac acier', 'Enduit / crépi', 'Pierre', 'Bardage métallique', 'Bardage bois', 'Je ne sais pas'] as const;
export const HEIGHTS = ['Plain-pied (moins de 5 m)', '1 étage (5 à 8 m)', '2 étages (8 à 12 m)', 'Plus de 12 m', 'Je ne sais pas'] as const;
export const CONDITIONS = ['Légèrement sale', 'Mousses visibles', 'Très encrassé', 'Tuiles ou éléments abîmés', 'Je ne sais pas'] as const;
export const ACCESS = ['Accès facile autour du bâtiment', 'Accès limité (mitoyen, rue étroite)', 'Arbres ou câbles à proximité', 'Je ne sais pas'] as const;

export const MAX_FILES = 5;
export const MAX_FILE_MB = 8;
export const ACCEPTED = ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'];

const phoneFr = /^(?:(?:\+|00)33\s?|0)[1-9](?:[\s.-]?\d{2}){4}$/;

const opt = (n: number) => z.string().trim().max(n).optional().or(z.literal(''));

export const leadSchema = z.object({
  building: z.enum(BUILDINGS, { errorMap: () => ({ message: 'Choisissez un type de bâtiment.' }) }),
  service: z.enum(SERVICES, { errorMap: () => ({ message: 'Choisissez une intervention.' }) }),
  surface: z.coerce.number({ invalid_type_error: 'Indiquez une surface en m².' }).int('Nombre entier, en m².').min(5, 'Surface trop petite (5 m² minimum).').max(50000, 'Surface trop grande : contactez-nous directement.').optional().or(z.literal('').transform(() => undefined)),
  material: z.enum(MATERIALS).optional(),
  height: z.enum(HEIGHTS).optional(),
  condition: z.enum(CONDITIONS).optional(),
  access: z.enum(ACCESS).optional(),
  postalCode: z.string().trim().regex(/^\d{5}$/, 'Code postal à 5 chiffres.'),
  city: z.string().trim().min(2, 'Indiquez la commune.').max(80),
  address: z.string().trim().max(160).optional().or(z.literal('')),
  name: z.string().trim().min(2, 'Indiquez votre nom.').max(80),
  phone: z.string().trim().regex(phoneFr, 'Numéro français, par exemple 06 12 34 56 78.'),
  email: z.string().trim().email('Adresse e-mail invalide.').max(120),
  message: z.string().trim().max(2000, '2000 caractères maximum.').optional().or(z.literal('')),
  source: z.string().trim().max(200).optional().or(z.literal('')),
  // Origine de la visite (voir src/lib/attribution.ts) : champs techniques, jamais saisis par le visiteur.
  utmSource: opt(120), utmMedium: opt(120), utmCampaign: opt(120), utmTerm: opt(120), utmContent: opt(120),
  clickId: z.enum(['google-ads', 'meta', 'microsoft-ads']).optional(),
  landing: opt(200), referrer: opt(120),
  consent: z.literal('on', { errorMap: () => ({ message: 'Votre accord est nécessaire pour traiter la demande.' }) }),
});

export type Lead = z.infer<typeof leadSchema>;
export const ATTRIBUTION_FIELDS = ['utmSource', 'utmMedium', 'utmCampaign', 'utmTerm', 'utmContent', 'clickId', 'landing', 'referrer'] as const;

/** Diagnostic préliminaire : constats et points d'attention. Aucun prix n'est calculé. */
export function preliminaryNotes(l: Partial<Lead>): string[] {
  const n: string[] = [];
  if (l.material === 'Fibrociment') n.push('Plaques en fibrociment : un diagnostic amiante sera demandé si le bâtiment date d’avant 1997. Aucun procédé abrasif.');
  if (l.condition === 'Tuiles ou éléments abîmés') n.push('Éléments abîmés : un passage de couvreur peut être nécessaire avant le nettoyage. Nous vous le dirons honnêtement.');
  if (l.building === 'Monument / bâtiment patrimonial') n.push('Bâtiment protégé ou patrimonial : l’intervention peut nécessiter une autorisation (DRAC, architecte des Bâtiments de France). Nous préparons le dossier technique avec vous.');
  if (l.height === 'Plus de 12 m') n.push('Bâtiment de grande hauteur : étude de vol spécifique et éventuelle visite technique.');
  if (l.access === 'Arbres ou câbles à proximité') n.push('Obstacles proches : nous vérifierons les distances de sécurité lors de l’étude.');
  if (l.access === 'Accès limité (mitoyen, rue étroite)') n.push('Accès limité : le périmètre de sécurité sera défini avec vous, et le voisinage informé si nécessaire.');
  if (l.surface && l.surface > 800) n.push('Grande surface : une visite technique permettra un devis précis et un planning par secteurs.');
  if (l.service === 'Démoussage / traitement de toiture') n.push('Le choix d’un éventuel traitement anti-mousse et de son mode d’application est fait au cas par cas, selon le produit et la réglementation.');
  if (!n.length) n.push('Aucun point bloquant identifié à ce stade. L’étude confirmera la faisabilité à partir de vos photos.');
  return n;
}

const PRO_BUILDINGS: readonly string[] = ['Bâtiment professionnel', 'Bâtiment agricole', 'Immeuble', 'Monument / bâtiment patrimonial'];
export const clientType = (l: Partial<Lead>) => (l.building && PRO_BUILDINGS.includes(l.building) ? 'Professionnel' : 'Particulier');
/** Priorité de traitement proposée au back-office (modifiable ensuite). */
export function priority(l: Partial<Lead>): 'Haute' | 'Normale' {
  if (clientType(l) === 'Professionnel' || (l.surface && l.surface >= 300)) return 'Haute';
  return 'Normale';
}
