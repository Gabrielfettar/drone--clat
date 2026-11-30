import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { prisma } from "@/lib/db";
import { inboxMessageWhere } from "@/lib/inbox-access";
import { draftReplyForMessage } from "@/lib/mail-agent";
import type { Role } from "@prisma/client";

export const maxDuration = 60;

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!can(session.user.role as Role, "call.log")) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const { id } = await params;
  const msg = await prisma.inboxMessage.findFirst({ where: { AND: [{ id }, inboxMessageWhere(session.user.id)] }, select: { id: true } });
  if (!msg) return NextResponse.json({ error: "Email introuvable" }, { status: 404 });
  try {
    const { guidance } = (await req.json().catch(() => ({}))) as { guidance?: string };
    const draft = await draftReplyForMessage(msg.id, typeof guidance === "string" ? guidance : undefined);
    return NextResponse.json(draft);
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Analyse impossible" }, { status: 502 });
  }
}
