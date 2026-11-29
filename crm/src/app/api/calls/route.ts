import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { auth } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { CALL_OUTCOME_META } from "@/lib/constants";
import type { CallOutcome, Role, LeadStatus } from "@prisma/client";

export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const role = session.user.role as Role;
  if (!can(role, "call.log")) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const { leadId, outcome, duration, notes } = await req.json();
  if (!leadId || !outcome || !CALL_OUTCOME_META[outcome as CallOutcome]) {
    return NextResponse.json({ error: "Invalid" }, { status: 400 });
  }

  const call = await prisma.call.create({
    data: {
      leadId,
      userId: session.user.id,
      outcome: outcome as CallOutcome,
      duration: Math.max(0, Number(duration) || 0),
      notes: notes ?? null,
      endedAt: new Date(),
    },
  });

  await prisma.activity.create({
    data: {
      type: "CALL",
      title: `a logué un appel — ${CALL_OUTCOME_META[outcome as CallOutcome].label}`,
      description: notes ?? null,
      leadId,
      userId: session.user.id,
    },
  });

  // Auto status updates on positive outcomes
  const statusMap: Partial<Record<CallOutcome, LeadStatus>> = {
    INTERESTED: "INTERESTED",
    MEETING_BOOKED: "BOOKED_CALL",
    NOT_INTERESTED: "LOST",
  };
  const next = statusMap[outcome as CallOutcome];
  if (next) {
    await prisma.lead.update({
      where: { id: leadId },
      data: { status: next, lastContactAt: new Date() },
    });
  } else {
    await prisma.lead.update({
      where: { id: leadId },
      data: { lastContactAt: new Date() },
    });
  }

  return NextResponse.json(call, { status: 201 });
}
