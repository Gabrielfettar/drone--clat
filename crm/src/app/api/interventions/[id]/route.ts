import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { auth } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { logAudit } from "@/lib/audit";
import { apiBody, apiHandler, ApiError } from "@/lib/api-helpers";
import { afterStatusChange, interventionInput, syncInterventionCalendar, toData } from "@/lib/interventions";
import type { Prisma, Role } from "@prisma/client";

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return apiHandler(async () => {
    const session = await auth();
    if (!session?.user) throw new ApiError("Connexion requise", 401);
    if (!can(session.user.role as Role, "intervention.write")) throw new ApiError("Accès refusé", 403);
    const { id } = await params;
    const before = await prisma.intervention.findUnique({ where: { id } });
    if (!before) throw new ApiError("Chantier introuvable", 404);
    const input = interventionInput.partial().parse(await apiBody(req));
    const data = toData(input, "update") as Prisma.InterventionUncheckedUpdateInput;
    // Fixer une date sur un chantier « à planifier » le passe en « planifié »
    if (input.scheduledAt && !input.status && before.status === "TO_SCHEDULE") data.status = "SCHEDULED";
    const updated = await prisma.intervention.update({ where: { id }, data });
    await afterStatusChange(updated, before.status, session.user.id);
    await syncInterventionCalendar(updated, session.user.id);
    await logAudit({ userId: session.user.id, action: "intervention.update", entityType: "Intervention", entityId: id, metadata: { fields: Object.keys(input) } });
    return NextResponse.json(updated);
  });
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  return apiHandler(async () => {
    const session = await auth();
    if (!session?.user) throw new ApiError("Connexion requise", 401);
    if (!can(session.user.role as Role, "intervention.delete")) throw new ApiError("Accès refusé", 403);
    const { id } = await params;
    const existing = await prisma.intervention.findUnique({ where: { id } });
    if (!existing) throw new ApiError("Chantier introuvable", 404);
    await syncInterventionCalendar({ ...existing, status: "CANCELED" }, session.user.id);
    await prisma.intervention.delete({ where: { id } });
    await logAudit({ userId: session.user.id, action: "intervention.delete", entityType: "Intervention", entityId: id });
    return NextResponse.json({ ok: true });
  });
}
