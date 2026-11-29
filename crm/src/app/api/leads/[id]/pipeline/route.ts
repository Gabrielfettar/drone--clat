import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { prisma } from "@/lib/db";
import { syncDealForLead } from "@/lib/deal-sync";
import type { Role } from "@prisma/client";

export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const role = session.user.role as Role;
  if (!can(role, "lead.update")) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const { id } = await params;
  const lead = await prisma.lead.findFirst({ where: { id, ...(role === "SALES" ? { ownerId: session.user.id } : {}) }, select: { id: true } });
  if (!lead) return NextResponse.json({ error: "Prospect introuvable" }, { status: 404 });
  const stage = await syncDealForLead(lead.id, session.user.id);
  return NextResponse.json({ stage });
}
