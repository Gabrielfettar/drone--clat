import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { auth } from "@/lib/auth";
import { logAudit } from "@/lib/audit";
import type { Role } from "@prisma/client";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Wipes ALL business data (leads, companies, deals, calls, tasks, campaigns,
 * activities). Keeps users, sessions, accounts and the audit log intact.
 * Disabled unless ALLOW_WIPE=1.
 *
 * Super Admin only.
 */
export async function POST(req: Request) {
  const session = await auth();
  const role = session?.user?.role as Role | undefined;

  if (!session?.user || role !== "SUPER_ADMIN") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  // Fermée par défaut : l'effacement total n'existe que si ALLOW_WIPE=1 est posé volontairement
  // (base de test). En production, ne jamais définir cette variable.
  if (process.env.ALLOW_WIPE !== "1") {
    await logAudit({ userId: session.user.id, action: "admin.wipe.refused", entityType: "Workspace" });
    return NextResponse.json({ error: "Effacement désactivé sur cet environnement (ALLOW_WIPE absent)." }, { status: 403 });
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
    campaignMembers,
    campaigns,
    tasks,
    calls,
    activities,
    deals,
    leads,
    companies,
  ] = await prisma.$transaction([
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
