import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { auth } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { logAudit } from "@/lib/audit";
import type { Role } from "@prisma/client";

export async function GET() {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!can(session.user.role as Role, "company.read")) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const companies = await prisma.company.findMany({
    orderBy: { updatedAt: "desc" },
    take: 100,
    include: { _count: { select: { leads: true, deals: true } } },
  });
  return NextResponse.json({ companies });
}

export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const role = session.user.role as Role;
  if (!can(role, "company.write")) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const body = await req.json();
  if (!body.name) return NextResponse.json({ error: "Name required" }, { status: 400 });

  // Map qualitative potential to score (also accept numeric directly)
  const potentialMap: Record<string, number> = { LOW: 25, MEDIUM: 50, HIGH: 75, VERY_HIGH: 90 };
  const acquisitionPotential =
    typeof body.acquisitionPotential === "number"
      ? body.acquisitionPotential
      : potentialMap[String(body.acquisitionPotential ?? "").toUpperCase()] ?? 50;

  const size = body.size || (body.staffCount ? String(body.staffCount) : null);

  const company = await prisma.company.create({
    data: {
      name: body.name,
      sector: body.sector || null,
      industry: body.industry || null,
      size,
      website: body.website || null,
      linkedinUrl: body.linkedinUrl || null,
      description: body.description || null,
      city: body.city || null,
      region: body.region || null,
      acquisitionPotential,
      estimatedBudget: body.estimatedBudget ? Number(body.estimatedBudget) : null,
      ownerId: session.user.id,
    },
  });

  await logAudit({
    userId: session.user.id,
    action: "company.create",
    entityType: "Company",
    entityId: company.id,
  });

  return NextResponse.json(company, { status: 201 });
}
