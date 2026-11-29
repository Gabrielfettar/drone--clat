import { z } from "zod";
import { campaignPresentationSchema } from "./campaign-email";

export const stepSchema = z.object({
  id: z.string().max(64).default(() => Math.random().toString(36).slice(2)),
  channel: z.enum(["EMAIL", "LINKEDIN", "CALL"]),
  subject: z.string().max(300).optional(),
  body: z.string().min(1).max(12000),
  delayHours: z.coerce.number().int().min(1).max(720).default(24),
  attachProgram: z.boolean().optional(),
  condition: z.enum(["NO_REPLY", "REPLIED"]).optional(),
});

export const sequenceSchema = z.object({
  name: z.string().trim().min(1).max(120),
  description: z.string().max(500).optional(),
  steps: z.array(stepSchema).min(1).max(20).refine((steps) => new Set(steps.map((s) => s.id)).size === steps.length, "Les identifiants des étapes doivent être uniques"),
  presentation: campaignPresentationSchema.optional(),
  dailyLimit: z.coerce.number().int().min(1).max(2000).optional().nullable(),
  senderAccountIds: z.array(z.string().max(64)).max(20).default([]),
  startAt: z.coerce.date().optional().nullable(),
});

export const sequenceUpdateSchema = sequenceSchema.partial().extend({
  status: z.enum(["ACTIVE", "PAUSED", "ARCHIVED"]).optional(),
  resumeCompleted: z.boolean().optional(),
  expectedUpdatedAt: z.string().datetime().optional(),
});
