import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { syncInboxes } from "@/lib/inbox";
import type { Role } from "@prisma/client";

export const maxDuration = 120;

export async function POST() {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!can(session.user.role as Role, "call.log")) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const results = await syncInboxes(session.user.id);
  return NextResponse.json({
    accounts: results.length,
    fetched: results.reduce((s, r) => s + r.fetched, 0),
    errors: results.filter((r) => r.error).map((r) => ({ accountId: r.accountId, error: r.error })),
  });
}
