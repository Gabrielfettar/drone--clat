import { z } from "zod";

const host = z.string().trim().max(200);

export const mailboxConfigSchema = z.object({
  provider: z.string().max(40).optional(),
  host: host.min(1, "Serveur SMTP requis"),
  port: z.coerce.number().int().min(1).max(65535),
  secure: z.boolean(),
  user: z.string().trim().min(1, "Identifiant SMTP requis").max(200),
  pass: z.string().max(500).optional(),
  fromName: z.string().trim().max(120).default(""),
  fromAddress: z.string().trim().email("Adresse d’envoi invalide"),
  imapHost: host.default(""),
  imapPort: z.coerce.number().int().min(1).max(65535).default(993),
  imapSecure: z.boolean().default(true),
  imapUser: z.string().trim().max(200).default(""),
  imapPass: z.string().max(500).optional(),
  signature: z.string().max(2000).default(""),
});

export const mailboxSchema = z.object({
  name: z.string().trim().min(1).max(120),
  kind: z.enum(["OUTREACH", "TEAM"]).default("OUTREACH"),
  /** Boîte d'équipe partagée (ex. contact@) : tous les utilisateurs de la messagerie la lisent et y répondent. */
  shared: z.boolean().default(false),
  config: mailboxConfigSchema,
  warmupMode: z.boolean().default(true),
  dailyQuota: z.coerce.number().int().min(1).max(2000).default(40),
  isDefault: z.boolean().default(false),
  active: z.boolean().default(true),
});

export const mailboxUpdateSchema = mailboxSchema.partial().extend({ config: mailboxConfigSchema.partial().optional() });

export function firstZodError(error: z.ZodError) {
  return error.issues[0]?.message ?? "Données invalides";
}
