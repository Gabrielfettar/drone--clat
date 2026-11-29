import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { auth } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { DEAL_STAGE_META } from "@/lib/constants";
import type { DealStage, Role } from "@prisma/client";

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const role = session.user.role as Role;
  if (!can(role, "deal.write")) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const { stage, position } = await req.json();
  if (!stage || !DEAL_STAGE_META[stage as DealStage]) {
    return NextResponse.json({ error: "Invalid stage" }, { status: 400 });
  }

  const previous = await prisma.deal.findUnique({ where: { id }, select: { stage: true, leadId: true } });
  const deal = await prisma.deal.update({
    where: { id },
    data: {
      stage: stage as DealStage,
      position: typeof position === "number" ? position : undefined,
    },
  });

  if (previous && previous.stage !== stage) {
    await prisma.activity.create({
      data: {
        type: "DEAL_STAGE_CHANGE",
        title: `a déplacé le deal en ${DEAL_STAGE_META[stage as DealStage].label}`,
        description: `${previous.stage} → ${stage}`,
        dealId: id,
        leadId: previous.leadId ?? null,
        userId: session.user.id,
      },
    });
  }

  return NextResponse.json(deal);
}
