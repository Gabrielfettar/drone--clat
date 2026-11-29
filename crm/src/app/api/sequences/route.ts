import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { prisma } from "@/lib/db";
import { sequenceSchema } from "@/lib/sequence-schema";
import type { Role } from "@prisma/client";

export async function GET() {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!can(session.user.role as Role, "call.read")) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const sequences = await prisma.sequence.findMany({
    where: { ownerId: session.user.id, status: { not: "ARCHIVED" } },
    orderBy: { createdAt: "desc" },
    include: { _count: { select: { enrollments: true } } },
  });
  return NextResponse.json({ sequences });
}

export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!can(session.user.role as Role, "call.log")) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const parsed = sequenceSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid" }, { status: 400 });

  const senderAccountIds = (
    await prisma.outreachAccount.findMany({ where: { id: { in: parsed.data.senderAccountIds }, ownerId: session.user.id, channel: "EMAIL", kind: "OUTREACH" }, select: { id: true } })
  ).map((a) => a.id);
  const sequence = await prisma.sequence.create({ data: { ...parsed.data, status: "PAUSED", senderAccountIds, ownerId: session.user.id } });
  return NextResponse.json({ sequence }, { status: 201 });
}
