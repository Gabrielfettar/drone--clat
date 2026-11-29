import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { auth } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { logAudit } from "@/lib/audit";
import { findOrCreateCompany } from "@/lib/company-sync";
import type { Role } from "@prisma/client";

const personSchema = z.object({
  type:        z.literal("PERSON"),
  firstName:   z.string().min(1),
  lastName:    z.string().min(1),
  title:       z.string().optional(),
  email:       z.string().email().optional().or(z.literal("")),
  phone:       z.string().optional(),
  rppsNumber:  z.string().optional(),
  specialty:   z.string().optional(),
  hospital:    z.string().optional(),
  city:        z.string().optional(),
  region:      z.string().optional(),
  linkedinUrl: z.string().optional(),
  website:     z.string().optional(),
  status:      z.string().optional(),
  source:      z.string().optional(),
  score:       z.number().min(0).max(100).optional(),
  notes:       z.string().optional(),
  companyId:   z.string().optional().or(z.literal("")),
  newCompanyName: z.string().optional(),
});

const contactSchema = z.object({
  firstName:   z.string().optional(),
  lastName:    z.string().optional(),
  email:       z.string().optional(),
  phone:       z.string().optional(),
  specialty:   z.string().optional(),
  title:       z.string().optional(),
});

const companySchema = z.object({
  type:        z.literal("COMPANY"),
  company: z.object({
    name:              z.string().min(1),
    sector:            z.string().optional(),
    website:           z.string().optional(),
    city:              z.string().optional(),
    region:            z.string().optional(),
    description:       z.string().optional(),
    acquisitionPotential: z.string().or(z.number()).optional(),
  }),
  contacts: z.array(contactSchema).optional(),
});

const createSchema = z.union([personSchema, companySchema]);

export async function GET(req: Request) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const role = session.user.role as Role;
  if (!can(role, "lead.read.assigned")) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const url = new URL(req.url);
  const q = url.searchParams.get("q") ?? undefined;
  const status = url.searchParams.get("status") ?? undefined;
  const limit = Math.min(Number(url.searchParams.get("limit") ?? 50), 200);

  const where: any = {};
  if (q) {
    where.OR = [
      { firstName: { contains: q, mode: "insensitive" } },
      { lastName:  { contains: q, mode: "insensitive" } },
      { email:     { contains: q, mode: "insensitive" } },
      { phone:     { contains: q, mode: "insensitive" } },
      { siren:      { contains: q, mode: "insensitive" } },
      { companyName:{ contains: q, mode: "insensitive" } },
    ];
  }
  if (status && status !== "all") where.status = status;
  if (role === "SALES") where.ownerId = session.user.id;

  const leads = await prisma.lead.findMany({
    where,
    take: limit,
    orderBy: { updatedAt: "desc" },
    include: { owner: { select: { name: true, image: true } } },
  });

  return NextResponse.json({ leads });
}

export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const role = session.user.role as Role;
  if (!can(role, "lead.create")) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const body = await req.json();
  const parsed = createSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid", issues: parsed.error.issues }, { status: 400 });
  }
  const data = parsed.data;

  // Handle PERSON type
  if (data.type === "PERSON") {
    let companyId: string | null = null;

    // Priority 1: explicit new company name from form
    if (data.newCompanyName?.trim()) {
      const c = await findOrCreateCompany(data.newCompanyName.trim(), {
        city: data.city || null,
        region: data.region || null,
        sector: data.specialty || null,
        ownerId: session.user.id,
      });
      companyId = c?.id ?? null;
    }
    // Priority 2: explicit existing companyId
    else if (data.companyId?.trim()) {
      companyId = data.companyId.trim();
    }
    // Priority 3: derive from hospital field (auto-link)
    else if (data.hospital?.trim()) {
      const c = await findOrCreateCompany(data.hospital.trim(), {
        siren: data.rppsNumber || null,
        city: data.city || null,
        region: data.region || null,
        sector: data.specialty || null,
        ownerId: session.user.id,
      });
      companyId = c?.id ?? null;
    }

    const lead = await prisma.lead.create({
      data: {
        firstName: data.firstName,
        lastName:  data.lastName,
        title:     data.title || null,
        email:     data.email || null,
        phone:     data.phone || null,
        siren:      data.rppsNumber || null,
        companyName:data.hospital || null,
        industry:   data.specialty || null,
        specialty: data.specialty || null,
        hospital:  data.hospital || null,
        city:      data.city || null,
        region:    data.region || null,
        linkedinUrl: data.linkedinUrl || null,
        website:   data.website || null,
        status:    (data.status as any) || "NEW",
        source:    (data.source as any) || "MANUAL",
        score:     data.score ?? 50,
        notes:     data.notes || null,
        ownerId:   session.user.id,
        companyId: companyId,
      },
    });

    await prisma.activity.create({
      data: {
        type: "SYSTEM",
        title: "a créé le lead",
        leadId: lead.id,
        userId: session.user.id,
      },
    });

    await logAudit({
      userId: session.user.id,
      action: "lead.create",
      entityType: "Lead",
      entityId: lead.id,
    });

    return NextResponse.json(lead, { status: 201 });
  }

  // Handle COMPANY type
  if (data.type === "COMPANY") {
    const companyData = data.company;
    
    // Create the company
    const company = await prisma.company.create({
      data: {
        name: companyData.name,
        sector: companyData.sector || null,
        website: companyData.website || null,
        city: companyData.city || null,
        region: companyData.region || null,
        description: companyData.description || null,
        acquisitionPotential: Number(companyData.acquisitionPotential) || 50,
        ownerId: session.user.id,
      },
    });

    // Create contacts as leads linked to the company
    const contactsToCreate = (data.contacts || []).filter(
      (c) => c.firstName?.trim() || c.lastName?.trim()
    );

    let contactsCreated = 0;
    for (const contact of contactsToCreate) {
      await prisma.lead.create({
        data: {
          firstName: contact.firstName?.trim() || "—",
          lastName:  contact.lastName?.trim() || "—",
          title:     contact.title || null,
          email:     contact.email || null,
          phone:     contact.phone || null,
          specialty: contact.specialty || null,
          hospital:  companyData.name, // Use company name as hospital
          city:      companyData.city || null,
          region:    companyData.region || null,
          status:    "NEW",
          source:    "MANUAL",
          score:     50,
          ownerId:   session.user.id,
          companyId: company.id,
        },
      });
      contactsCreated++;
    }

    await prisma.activity.create({
      data: {
        type: "SYSTEM",
        title: "a créé l'entreprise",
        companyId: company.id,
        userId: session.user.id,
      },
    });

    await logAudit({
      userId: session.user.id,
      action: "company.create",
      entityType: "Company",
      entityId: company.id,
    });

    return NextResponse.json({ 
      companyId: company.id, 
      contactsCreated,
      message: `Entreprise créée avec ${contactsCreated} contacts` 
    }, { status: 201 });
  }

  return NextResponse.json({ error: "Unknown type" }, { status: 400 });
}
