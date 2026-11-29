import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { analyzeTeamInbox } from "@/lib/mail-agent";
import type { Role } from "@prisma/client";

export const maxDuration = 300;

export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!can(session.user.role as Role, "call.log")) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const { days, guidance } = (await req.json().catch(() => ({}))) as { days?: number; guidance?: string };
  try {
    return NextResponse.json(await analyzeTeamInbox(session.user.id, days ?? 7, typeof guidance === "string" ? guidance : undefined));
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Analyse impossible" }, { status: 502 });
  }
}
