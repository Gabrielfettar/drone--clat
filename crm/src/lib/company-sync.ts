import { prisma } from "@/lib/db";
import { getNafSector } from "@/lib/naf-sectors";

/**
 * Normalize a hospital/company name for case-insensitive lookup.
 * Trims and collapses internal whitespace, but preserves casing for display.
 */
function normalizeName(name: string): string {
  return name.trim().replace(/\s+/g, " ");
}

const NAF_LIKE_RE = /^\d{2,4}[a-zA-Z]?$/;

function looksLikeNaf(value?: string | null): string | null {
  if (!value) return null;
  const trimmed = value.trim().replace(/\s/g, "");
  return NAF_LIKE_RE.test(trimmed) ? trimmed : null;
}

function resolveCompanyNaf(
  explicitNaf?: string | null,
  sectorValue?: string | null,
): { naf: string | null; nafSector: string | null } {
  const naf = explicitNaf || looksLikeNaf(sectorValue);
  return { naf, nafSector: naf ? getNafSector(naf) : null };
}

/**
 * Find an existing Company by case-insensitive name match, or create one.
 * Optional extra fields are only applied at creation time.
 */
export async function findOrCreateCompany(
  rawName: string,
  extra?: { siren?: string | null; legalForm?: string | null; postalCode?: string | null; size?: string | null; city?: string | null; region?: string | null; sector?: string | null; naf?: string | null; ownerId?: string | null },
): Promise<{ id: string; name: string; created: boolean } | null> {
  const name = normalizeName(rawName || "");
  if (!name) return null;

  // Case-insensitive lookup
  const existing = await prisma.company.findFirst({
    where: { name: { equals: name, mode: "insensitive" } },
    select: { id: true, name: true },
  });
  if (existing) return { ...existing, created: false };

  const naf = extra?.naf || null;
  const company = await prisma.company.create({
    data: {
      name,
      siren: extra?.siren || null,
      legalForm: extra?.legalForm || null,
      postalCode: extra?.postalCode || null,
      size: extra?.size || null,
      city: extra?.city || null,
      region: extra?.region || null,
      sector: extra?.sector || null,
      naf,
      nafSector: naf ? getNafSector(naf) : null,
      ownerId: extra?.ownerId || null,
    },
    select: { id: true, name: true },
  });
  return { ...company, created: true };
}

/**
 * Ensure a lead is linked to a Company that matches its `hospital` field.
 * - If the lead has no hospital, do nothing.
 * - If the lead already has a companyId whose name matches the hospital, do nothing.
 * - Otherwise, find-or-create the company and update lead.companyId.
 *
 * Returns the resolved companyId (or null if hospital is empty).
 */
export async function ensureLeadCompany(
  leadId: string,
  ownerId?: string | null,
): Promise<string | null> {
  const lead = await prisma.lead.findUnique({
    where: { id: leadId },
    select: {
      id: true,
      hospital: true,
      siren: true,
      legalForm: true,
      postalCode: true,
      employeeRange: true,
      city: true,
      region: true,
      specialty: true,
      naf: true,
      companyId: true,
      company: { select: { id: true, name: true } },
    },
  });
  if (!lead) return null;

  const hospital = (lead.hospital || "").trim();
  if (!hospital) return lead.companyId ?? null;

  // Already linked correctly?
  if (lead.company && normalizeName(lead.company.name).toLowerCase() === normalizeName(hospital).toLowerCase()) {
    return lead.companyId;
  }

  const company = await findOrCreateCompany(hospital, {
    siren: lead.siren,
    legalForm: lead.legalForm,
    postalCode: lead.postalCode,
    size: lead.employeeRange,
    city: lead.city,
    region: lead.region,
    sector: lead.specialty || undefined,
    naf: lead.naf || undefined,
    ownerId: ownerId ?? null,
  });
  if (!company) return lead.companyId ?? null;

  if (lead.companyId !== company.id) {
    await prisma.lead.update({
      where: { id: leadId },
      data: { companyId: company.id },
    });
  }
  return company.id;
}

/**
 * Backfill: for every lead with `hospital` but no `companyId` (or mismatched),
 * find-or-create the company and link.
 * Returns counts of companies created and leads linked.
 */
export async function backfillCompaniesFromHospitals(
  options?: { ownerId?: string | null; dryRun?: boolean },
): Promise<{ companiesCreated: number; leadsLinked: number; total: number }> {
  const ownerId = options?.ownerId ?? null;
  const dryRun = options?.dryRun ?? false;

  // Pull all leads with a non-empty hospital
  const leads = await prisma.lead.findMany({
    where: {
      hospital: { not: null },
      NOT: { hospital: "" },
    },
    select: {
      id: true,
      hospital: true,
      siren: true,
      legalForm: true,
      postalCode: true,
      employeeRange: true,
      city: true,
      region: true,
      specialty: true,
      naf: true,
      companyId: true,
    },
  });

  // Group by normalized hospital name
  const byKey = new Map<string, { display: string; sample: typeof leads[number]; leadIds: string[] }>();
  for (const l of leads) {
    const display = normalizeName(l.hospital || "");
    if (!display) continue;
    const key = display.toLowerCase();
    const entry = byKey.get(key);
    if (entry) entry.leadIds.push(l.id);
    else byKey.set(key, { display, sample: l, leadIds: [l.id] });
  }

  // Pre-load all matching companies in one query
  const allNames = Array.from(byKey.values()).map((e) => e.display);
  const companies = allNames.length
    ? await prisma.company.findMany({
        where: { name: { in: allNames, mode: "insensitive" } },
        select: { id: true, name: true },
      })
    : [];
  const companyByKey = new Map<string, { id: string; name: string }>();
  for (const c of companies) companyByKey.set(c.name.toLowerCase(), c);

  let companiesCreated = 0;
  let leadsLinked = 0;

  for (const [key, entry] of byKey) {
    let company = companyByKey.get(key);
    const { naf, nafSector } = resolveCompanyNaf(entry.sample.naf, entry.sample.specialty);
    if (!company) {
      if (!dryRun) {
        const created = await prisma.company.create({
          data: {
            name: entry.display,
            siren: entry.sample.siren || null,
            legalForm: entry.sample.legalForm || null,
            postalCode: entry.sample.postalCode || null,
            size: entry.sample.employeeRange || null,
            city: entry.sample.city || null,
            region: entry.sample.region || null,
            sector: entry.sample.specialty || null,
            naf,
            nafSector,
            ownerId,
          },
          select: { id: true, name: true },
        });
        company = created;
      }
      companiesCreated++;
    }
    if (!company) continue;

    if (!dryRun) {
      await prisma.company.update({
        where: { id: company.id },
        data: {
          siren: entry.sample.siren || undefined,
          legalForm: entry.sample.legalForm || undefined,
          postalCode: entry.sample.postalCode || undefined,
          size: entry.sample.employeeRange || undefined,
          sector: entry.sample.specialty || undefined,
          naf: naf || undefined,
          nafSector: nafSector || undefined,
        },
      });
    }

    // Link leads whose companyId is null OR mismatched
    const toLink: string[] = [];
    for (const id of entry.leadIds) {
      const lead = leads.find((x: any) => x.id === id);
      if (!lead?.companyId || lead.companyId !== company.id) toLink.push(id);
    }
    if (toLink.length && !dryRun) {
      const result = await prisma.lead.updateMany({
        where: { id: { in: toLink } },
        data: { companyId: company.id },
      });
      leadsLinked += result.count;
    } else {
      leadsLinked += toLink.length;
    }
  }

  return { companiesCreated, leadsLinked, total: leads.length };
}
