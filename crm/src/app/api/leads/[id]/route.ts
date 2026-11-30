import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { auth } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { logAudit } from "@/lib/audit";
import { findOrCreateCompany } from "@/lib/company-sync";
import { leadScope, pickLeadUpdate } from "@/lib/lead-access";
import type { Role } from "@prisma/client";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const scope = leadScope(session.user.role as Role, session.user.id);
  if (!scope) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  // Un commercial ne lit que ses fiches : hors de son périmètre, la fiche est « introuvable ».
  const lead = await prisma.lead.findFirst({
    where: { id, ...scope },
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

  const scope = leadScope(role, session.user.id);
  if (!scope) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  if (!(await prisma.lead.findFirst({ where: { id, ...scope }, select: { id: true } }))) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  let raw: Record<string, unknown>;
  try { raw = await req.json(); } catch { return NextResponse.json({ error: "JSON invalide" }, { status: 400 }); }
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return NextResponse.json({ error: "Requête invalide" }, { status: 400 });
  const { propagateToCompany, ...rest } = raw;
  // Seuls les champs de la liste blanche sont écrits (voir lib/lead-access.ts) : plus d'affectation en masse.
  const picked = pickLeadUpdate(rest, { canAssign: can(role, "lead.assign") });
  if (picked.error) return NextResponse.json({ error: picked.error }, { status: 400 });
  const body = picked.data as Record<string, any>;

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
    }
  } else if (body.hospital === null && body.companyId === undefined) {
    // Hospital cleared → unlink from company
    body.companyId = null;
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
        where: { AND: [...filters, scope] },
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
