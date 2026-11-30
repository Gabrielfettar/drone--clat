import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { auth } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { logAudit } from "@/lib/audit";
import { DealStage, type Role } from "@prisma/client";

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const role = session.user.role as Role;
  if (!can(role, "deal.write")) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const body = await req.json();
  const { title, value, stage, probability, expectedCloseAt, leadId } = body;

  if (title !== undefined && !String(title).trim()) {
    return NextResponse.json({ error: "Titre requis" }, { status: 400 });
  }

  if (body.color !== undefined && body.color !== null && !["red", "orange", "blue", "green", "purple"].includes(body.color)) {
    return NextResponse.json({ error: "Couleur invalide" }, { status: 400 });
  }

  const data: Record<string, unknown> = {};
  if (body.color !== undefined) data.color = body.color;
  if (title !== undefined)           data.title          = String(title).trim();
  if (value !== undefined)           data.value          = Number(value) || 0;
  if (stage !== undefined) {
    if (!Object.values(DealStage).includes(stage)) return NextResponse.json({ error: "Étape invalide" }, { status: 400 });
    data.stage = stage as DealStage;
  }
  if (probability !== undefined)     data.probability    = Math.min(100, Math.max(0, Number(probability)));
  if (leadId !== undefined)          data.leadId         = leadId || null;
  if ("expectedCloseAt" in body)
    data.expectedCloseAt = expectedCloseAt ? new Date(expectedCloseAt) : null;

  const deal = await prisma.deal.update({ where: { id }, data });

  await logAudit({
    userId: session.user.id,
    action: "deal.update",
    entityType: "Deal",
    entityId: id,
  });

  return NextResponse.json(deal);
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const role = session.user.role as Role;
  if (!can(role, "deal.delete")) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  await prisma.deal.delete({ where: { id } });

  await logAudit({
    userId: session.user.id,
    action: "deal.delete",
    entityType: "Deal",
    entityId: id,
  });

  return NextResponse.json({ ok: true });
}
