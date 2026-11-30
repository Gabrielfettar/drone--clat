import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { leadScope } from "@/lib/lead-access";
import type { Role } from "@prisma/client";

/** Latest inbound-lead events for the topbar bell. */
export async function GET() {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const scope = leadScope(session.user.role as Role, session.user.id);
  if (!scope) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  // Un commercial ne voit que les demandes entrantes de ses propres fiches.
  const items = await prisma.activity.findMany({
    where: { type: "SYSTEM", metadata: { path: ["inbound"], equals: true }, ...(Object.keys(scope).length ? { lead: scope } : {}) },
    orderBy: { createdAt: "desc" },
    take: 15,
    select: { id: true, title: true, createdAt: true, leadId: true },
  });
  return NextResponse.json(items);
}
