import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { auth } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { logAudit } from "@/lib/audit";
import { LEAD_STATUS_META } from "@/lib/constants";
import { leadScope } from "@/lib/lead-access";
import type { Role, LeadStatus } from "@prisma/client";

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const role = session.user.role as Role;
  if (!can(role, "lead.update")) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const { status } = await req.json();
  if (!status || !LEAD_STATUS_META[status as LeadStatus]) {
    return NextResponse.json({ error: "Invalid status" }, { status: 400 });
  }

  const scope = leadScope(role, session.user.id);
  if (!scope) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const previous = await prisma.lead.findFirst({ where: { id, ...scope }, select: { status: true } });
  if (!previous) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const lead = await prisma.lead.update({
    where: { id },
    data: { status: status as LeadStatus, lastContactAt: new Date() },
  });

  await prisma.activity.create({
    data: {
      type: "STATUS_CHANGE",
      title: `a changé le statut`,
      description: `${previous?.status ?? "—"} → ${status}`,
      leadId: id,
      userId: session.user.id,
    },
  });

  await logAudit({
    userId: session.user.id,
    action: "lead.status",
    entityType: "Lead",
    entityId: id,
    metadata: { from: previous?.status, to: status },
  });

  return NextResponse.json(lead);
}
