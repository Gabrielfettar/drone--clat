import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { auth } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { logAudit } from "@/lib/audit";
import { findOrCreateCompany } from "@/lib/company-sync";
import type { Role } from "@prisma/client";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const lead = await prisma.lead.findUnique({
    where: { id },
    include: {
      owner: { select: { id: true, name: true, email: true, image: true } },
      company: true,
      activities: { orderBy: { createdAt: "desc" }, include: { user: { select: { name: true, image: true } } } },
      calls: { orderBy: { createdAt: "desc" }, include: { user: { select: { name: true, image: true } } } },
      tasks: { orderBy: { dueAt: "asc" }, include: { owner: { select: { name: true, image: true } } } },
      deals: { orderBy: { updatedAt: "desc" } },
    },
  });
  if (!lead) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json(lead);
}

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const role = session.user.role as Role;
  if (!can(role, "lead.update")) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const { propagateToCompany, ...body } = await req.json();

  // If hospital is being updated and no explicit companyId is set, auto-link to a Company
  if (typeof body.hospital === "string" && body.companyId === undefined) {
    const trimmed = body.hospital.trim();
    if (trimmed) {
      const c = await findOrCreateCompany(trimmed, {
        city: body.city ?? null,
        region: body.region ?? null,
        sector: body.specialty ?? null,
        ownerId: session.user.id,
      });
      if (c?.id) body.companyId = c.id;
    } else {
      // Hospital cleared → unlink from company
      body.companyId = null;
    }
  }

  const lead = await prisma.lead.update({ where: { id }, data: body });

  // If status changed + propagateToCompany, sync all leads from the same establishment
  if (body.status && propagateToCompany) {
    const filters: any[] = [{ id: { not: id } }];
    if (lead.companyId) {
      filters.push({ companyId: lead.companyId });
    } else if (lead.hospital) {
      filters.push({ hospital: { equals: lead.hospital, mode: "insensitive" } });
    }
    if (filters.length > 1) {
      await prisma.lead.updateMany({
        where: { AND: filters },
        data: { status: body.status },
      });
    }
  }

  await logAudit({
    userId: session.user.id,
    action: "lead.update",
    entityType: "Lead",
    entityId: id,
    metadata: body,
  });

  return NextResponse.json(lead);
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const role = session.user.role as Role;
  if (!can(role, "lead.delete")) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  await prisma.lead.delete({ where: { id } });
  await logAudit({
    userId: session.user.id,
    action: "lead.delete",
    entityType: "Lead",
    entityId: id,
  });
  return NextResponse.json({ ok: true });
}
