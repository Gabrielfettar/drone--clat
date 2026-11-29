import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { auth } from "@/lib/auth";
import { logAudit } from "@/lib/audit";
import type { Role } from "@prisma/client";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Wipes ALL business data (leads, companies, deals, calls, tasks, campaigns,
 * activities, audit logs). Keeps users, sessions, accounts intact so admins
 * stay logged in.
 *
 * Super Admin only.
 */
export async function POST(req: Request) {
  const session = await auth();
  const role = session?.user?.role as Role | undefined;

  if (!session?.user || role !== "SUPER_ADMIN") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  // Optional safety check: require body { confirm: "WIPE" }
  let confirm: string | undefined;
  try {
    const body = await req.json();
    confirm = body?.confirm;
  } catch {
    /* ignore */
  }
  if (confirm !== "WIPE") {
    return NextResponse.json(
      { error: "Confirmation manquante. Envoie { confirm: 'WIPE' }." },
      { status: 400 }
    );
  }

  // Order matters: respect FK constraints
  const [
    auditLogs,
    campaignMembers,
    campaigns,
    tasks,
    calls,
    activities,
    deals,
    leads,
    companies,
  ] = await prisma.$transaction([
    prisma.auditLog.deleteMany({}),
    prisma.campaignMember.deleteMany({}),
    prisma.campaign.deleteMany({}),
    prisma.task.deleteMany({}),
    prisma.call.deleteMany({}),
    prisma.activity.deleteMany({}),
    prisma.deal.deleteMany({}),
    prisma.lead.deleteMany({}),
    prisma.company.deleteMany({}),
  ]);

  await logAudit({
    userId: session.user.id,
    action: "admin.wipe",
    entityType: "Workspace",
    metadata: {
      counts: {
        auditLogs: auditLogs.count,
        campaigns: campaigns.count,
        tasks: tasks.count,
        calls: calls.count,
        activities: activities.count,
        deals: deals.count,
        leads: leads.count,
        companies: companies.count,
      },
    },
  });

  return NextResponse.json({
    ok: true,
    deleted: {
      auditLogs: auditLogs.count,
      campaignMembers: campaignMembers.count,
      campaigns: campaigns.count,
      tasks: tasks.count,
      calls: calls.count,
      activities: activities.count,
      deals: deals.count,
      leads: leads.count,
      companies: companies.count,
    },
  });
}
