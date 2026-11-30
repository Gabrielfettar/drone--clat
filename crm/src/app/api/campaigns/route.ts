import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { auth } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { logAudit } from "@/lib/audit";
import type { CampaignChannel, ClientType, Role } from "@prisma/client";

export async function GET() {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!can(session.user.role as Role, "campaign.read")) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const campaigns = await prisma.campaign.findMany({
    orderBy: { updatedAt: "desc" },
    take: 100,
    include: { owner: { select: { name: true, image: true } } },
  });
  return NextResponse.json({ campaigns });
}

export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const role = session.user.role as Role;
  if (!can(role, "campaign.write")) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const body = await req.json();
  if (!body.name) return NextResponse.json({ error: "Name required" }, { status: 400 });

  const campaign = await prisma.campaign.create({
    data: {
      name: body.name,
      description: body.description || null,
      channel: (body.channel as CampaignChannel) || "EMAIL",
      subject: body.subject || null,
      body: body.body || null,
      fromName: body.fromName || null,
      fromEmail: body.fromEmail || null,
      targetSpecialty: body.targetSpecialty || null,
      targetRegion: body.targetRegion || null,
      targetClientType: (body.targetClientType as ClientType) || null,
      ownerId: session.user.id,
    },
  });

  await logAudit({
    userId: session.user.id,
    action: "campaign.create",
    entityType: "Campaign",
    entityId: campaign.id,
  });

  return NextResponse.json(campaign, { status: 201 });
}
