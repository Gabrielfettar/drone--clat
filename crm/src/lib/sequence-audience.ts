import { z } from "zod";
import { OPT_OUT_TAG } from "@/lib/outreach";
import type { Prisma } from "@prisma/client";

export const LEAD_STATUS_VALUES = ["NEW", "CONTACTED", "REPLIED", "INTERESTED", "BOOKED_CALL", "NEGOTIATION", "WON", "LOST", "INACTIVE"] as const;

export const audienceFilterSchema = z.object({
  q: z.string().trim().max(120).optional(),
  status: z.array(z.enum(LEAD_STATUS_VALUES)).max(9).optional(),
  sector: z.string().trim().max(120).optional(),
  region: z.string().trim().max(120).optional(),
  city: z.string().trim().max(120).optional(),
  department: z.string().trim().regex(/^\d{0,3}$/).optional(),
  tag: z.string().trim().max(60).optional(),
  hasEmail: z.boolean().optional(),
  hasLinkedIn: z.boolean().optional(),
});

export type AudienceFilter = z.infer<typeof audienceFilterSchema>;

const ci = (value: string) => ({ contains: value, mode: "insensitive" as const });

/** Prospects matching the filter that are not already in the campaign and did not opt out. */
export function audienceWhere(sequenceId: string, f: AudienceFilter, scope: { ownerId?: string }): Prisma.LeadWhereInput {
  const and: Prisma.LeadWhereInput[] = [];
  if (scope.ownerId) and.push({ ownerId: scope.ownerId });
  if (f.status?.length) and.push({ status: { in: f.status } });
  if (f.sector) and.push({ OR: [{ specialty: ci(f.sector) }, { industry: ci(f.sector) }, { company: { nafSector: ci(f.sector) } }, { company: { sector: ci(f.sector) } }] });
  if (f.region) and.push({ region: ci(f.region) });
  if (f.city) and.push({ city: ci(f.city) });
  if (f.department) and.push({ postalCode: { startsWith: f.department } });
  if (f.tag) and.push({ tags: { has: f.tag } });
  if (f.hasEmail) and.push({ email: { contains: "@" } });
  if (f.hasLinkedIn) and.push({ linkedinUrl: ci("linkedin.com") });
  if (f.q) and.push({ OR: [{ firstName: ci(f.q) }, { lastName: ci(f.q) }, { companyName: ci(f.q) }, { email: ci(f.q) }, { specialty: ci(f.q) }] });
  return {
    AND: and,
    NOT: [{ sequenceEnrollments: { some: { sequenceId } } }, { tags: { has: OPT_OUT_TAG } }],
  };
}

export function parseAudienceSearchParams(params: URLSearchParams): AudienceFilter {
  const parsed = audienceFilterSchema.safeParse({
    q: params.get("q") || undefined,
    status: params.getAll("status").filter(Boolean),
    sector: params.get("sector") || undefined,
    region: params.get("region") || undefined,
    city: params.get("city") || undefined,
    department: params.get("department") || undefined,
    tag: params.get("tag") || undefined,
    hasEmail: params.get("hasEmail") === "true",
    hasLinkedIn: params.get("hasLinkedIn") === "true",
  });
  return parsed.success ? parsed.data : {};
}
