import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { auth } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { logAudit } from "@/lib/audit";
import { backfillCompaniesFromHospitals } from "@/lib/company-sync";
import type { Role, LeadStatus, AcquisitionSource } from "@prisma/client";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const STATUS_VALUES = [
  "NEW", "CONTACTED", "REPLIED", "INTERESTED", "BOOKED_CALL",
  "NEGOTIATION", "WON", "LOST", "INACTIVE",
] as const;
const SOURCE_VALUES = [
  "MANUAL", "COLD_OUTREACH", "LINKEDIN", "REFERRAL", "WEBSITE",
  "INBOUND", "EVENT", "PARTNER", "IMPORT", "OTHER",
] as const;

const leadSchema = z.object({
  firstName: z.string().trim().min(1),
  lastName: z.string().trim().min(1),
  title: z.string().trim().optional().nullable(),
  email: z.string().trim().email().optional().nullable().or(z.literal("")),
  phone: z.string().trim().optional().nullable(),
  siren: z.string().trim().optional().nullable(),
  companyName: z.string().trim().optional().nullable(),
  legalForm: z.string().trim().optional().nullable(),
  industry: z.string().trim().optional().nullable(),
  naf: z.string().trim().optional().nullable(),
  postalCode: z.string().trim().optional().nullable(),
  employeeRange: z.string().trim().optional().nullable(),
  staffCount: z.coerce.number().int().nonnegative().optional().nullable(),
  linkedinUrl: z.string().trim().optional().nullable(),
  website: z.string().trim().optional().nullable(),
  city: z.string().trim().optional().nullable(),
  region: z.string().trim().optional().nullable(),
  country: z.string().trim().optional().nullable(),
  status: z.enum(STATUS_VALUES).optional(),
  source: z.enum(SOURCE_VALUES).optional(),
  score: z.coerce.number().int().min(0).max(100).optional(),
  tags: z.union([z.string(), z.array(z.string())]).optional().nullable(),
  assignedTo: z.string().trim().optional().nullable(),
  notes: z.string().optional().nullable(),
});

const bodySchema = z.object({
  rows: z.array(z.record(z.string(), z.any())).min(1).max(5000),
});

export async function POST(req: Request) {
  const session = await auth();
  const role = session?.user?.role as Role | undefined;
  if (!session?.user || !can(role, "lead.create")) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  let payload: { rows: Record<string, unknown>[] };
  try {
    payload = bodySchema.parse(await req.json());
  } catch (e) {
    return NextResponse.json({ error: "Invalid payload", details: String(e) }, { status: 400 });
  }

  const errors: { row: number; reason: string }[] = [];
  const valid: any[] = [];

  payload.rows.forEach((raw, idx) => {
    const parsed = leadSchema.safeParse(raw);
    if (!parsed.success) {
      errors.push({
        row: idx + 1,
        reason: parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "),
      });
      return;
    }
    const d = parsed.data;
    const tags =
      typeof d.tags === "string"
        ? d.tags.split(/[,;]/).map((t) => t.trim()).filter(Boolean)
        : Array.isArray(d.tags)
        ? d.tags
        : [];

    valid.push({
      firstName: d.firstName,
      lastName: d.lastName,
      title: d.title || null,
      email: d.email && d.email !== "" ? d.email.toLowerCase() : null,
      phone: d.phone || null,
      siren: d.siren || null,
      companyName: d.companyName || null,
      legalForm: d.legalForm || null,
      industry: d.industry || null,
      naf: d.naf || null,
      postalCode: d.postalCode || null,
      employeeRange: d.employeeRange || null,
      hospital: d.companyName || null,
      specialty: d.industry || null,
      staffCount: d.staffCount ?? null,
      linkedinUrl: d.linkedinUrl || null,
      website: d.website || null,
      city: d.city || null,
      region: d.region || null,
      country: d.country || "France",
      status: (d.status ?? "NEW") as LeadStatus,
      source: (d.source ?? "MANUAL") as AcquisitionSource,
      score: d.score ?? 50,
      tags,
      assignedTo: d.assignedTo || null,
      notes: d.notes || null,
      ownerId: session.user.id,
    });
  });

  // Dedup contacts by email while allowing several contacts for the same company
  const inputEmails = valid.map((v) => v.email).filter(Boolean) as string[];

  const existing = await prisma.lead.findMany({
    where: {
      email: inputEmails.length ? { in: inputEmails } : undefined,
    },
    select: { email: true },
  });
  const dupEmails = new Set(existing.map((e) => e.email).filter(Boolean));

  const toCreate = valid.filter((v) => !v.email || !dupEmails.has(v.email));

  const assignableUsers = await prisma.user.findMany({
    where: { isActive: true, role: { notIn: ["CLIENT", "FIELD"] } },
    select: { id: true, name: true, email: true },
  });
  const dataToCreate = toCreate.map(({ assignedTo, ...lead }) => {
    if (!assignedTo) return lead;
    const needle = assignedTo.trim().toLowerCase();
    const owner = assignableUsers.find(
      (user) => user.email.toLowerCase() === needle || user.name?.toLowerCase() === needle,
    );
    return { ...lead, ownerId: owner?.id ?? lead.ownerId };
  });

  let created = 0;
  if (dataToCreate.length) {
    const result = await prisma.lead.createMany({
      data: dataToCreate,
      skipDuplicates: true,
    });
    created = result.count;
  }

  // Auto-create + link companies for any imported leads with a hospital field
  let companiesCreated = 0;
  let leadsLinked = 0;
  try {
    const r = await backfillCompaniesFromHospitals({ ownerId: session.user.id });
    companiesCreated = r.companiesCreated;
    leadsLinked = r.leadsLinked;
  } catch (e) {
    console.error("backfill companies failed:", e);
  }

  await logAudit({
    userId: session.user.id,
    action: "lead.import",
    entityType: "Lead",
    metadata: {
      total: payload.rows.length,
      created,
      skipped: valid.length - toCreate.length,
      errors: errors.length,
      companiesCreated,
      leadsLinked,
    },
  });

  return NextResponse.json({
    ok: true,
    total: payload.rows.length,
    created,
    skippedDuplicates: valid.length - toCreate.length,
    errors,
    companiesCreated,
    leadsLinked,
  });
}
