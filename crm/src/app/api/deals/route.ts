import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { auth } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { logAudit } from "@/lib/audit";
import type { DealStage, Role } from "@prisma/client";

export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const role = session.user.role as Role;
  if (!can(role, "deal.write")) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const { title, value, stage, leadId, companyId, expectedCloseAt, probability } = await req.json();
  if (!title) return NextResponse.json({ error: "Invalid" }, { status: 400 });

  const deal = await prisma.deal.create({
    data: {
      title,
      value: Number(value) || 0,
      stage: (stage as DealStage) ?? "DISCOVERY",
      probability: Number(probability) || 20,
      expectedCloseAt: expectedCloseAt ? new Date(expectedCloseAt) : null,
      leadId: leadId ?? null,
      companyId: companyId ?? null,
      ownerId: session.user.id,
    },
  });

  await prisma.activity.create({
    data: {
      type: "SYSTEM",
      title: `a créé le deal ${title}`,
      leadId: leadId ?? null,
      dealId: deal.id,
      userId: session.user.id,
    },
  });

  await logAudit({
    userId: session.user.id,
    action: "deal.create",
    entityType: "Deal",
    entityId: deal.id,
  });

  return NextResponse.json(deal, { status: 201 });
}
