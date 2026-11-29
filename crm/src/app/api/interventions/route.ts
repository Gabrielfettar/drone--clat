import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { auth } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { logAudit } from "@/lib/audit";
import { apiBody, apiHandler, ApiError } from "@/lib/api-helpers";
import { interventionInput, onInterventionCreated, syncInterventionCalendar, toData } from "@/lib/interventions";
import type { Prisma, Role } from "@prisma/client";

export async function GET(req: Request) {
  return apiHandler(async () => {
    const session = await auth();
    if (!session?.user) throw new ApiError("Connexion requise", 401);
    if (!can(session.user.role as Role, "intervention.read")) throw new ApiError("Accès refusé", 403);
    const url = new URL(req.url);
    const from = url.searchParams.get("from"), to = url.searchParams.get("to");
    const where: Prisma.InterventionWhereInput = from && to ? { scheduledAt: { gte: new Date(from), lt: new Date(to) } } : {};
    const items = await prisma.intervention.findMany({ where, orderBy: [{ scheduledAt: "asc" }, { createdAt: "desc" }], take: 500, include: { lead: { select: { id: true, firstName: true, lastName: true, phone: true } }, pilot: { select: { id: true, name: true } }, crew: { select: { id: true, name: true } } } });
    return NextResponse.json(items);
  });
}

export async function POST(req: Request) {
  return apiHandler(async () => {
    const session = await auth();
    if (!session?.user) throw new ApiError("Connexion requise", 401);
    if (!can(session.user.role as Role, "intervention.write")) throw new ApiError("Accès refusé", 403);
    const input = interventionInput.parse(await apiBody(req));
    const data = toData(input, "create") as Prisma.InterventionUncheckedCreateInput;
    if (!data.status) data.status = data.scheduledAt ? "SCHEDULED" : "TO_SCHEDULE";
    const created = await prisma.intervention.create({ data });
    await onInterventionCreated(created, session.user.id);
    await syncInterventionCalendar(created, session.user.id);
    await logAudit({ userId: session.user.id, action: "intervention.create", entityType: "Intervention", entityId: created.id });
    return NextResponse.json(created, { status: 201 });
  });
}
