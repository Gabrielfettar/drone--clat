import { NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { prisma } from "@/lib/db";
import { audienceFilterSchema, audienceWhere } from "@/lib/sequence-audience";
import type { Role } from "@prisma/client";

const MAX_BULK = 2000;

const schema = z.union([
  z.object({ leadIds: z.array(z.string().max(64)).min(1).max(MAX_BULK) }),
  z.object({ filter: audienceFilterSchema }),
]);

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!can(session.user.role as Role, "call.log")) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const { id } = await params;
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid" }, { status: 400 });

  const sequence = await prisma.sequence.findFirst({ where: { id, ownerId: session.user.id }, select: { startAt: true } });
  if (!sequence) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const ownerId = session.user.role === "SALES" ? session.user.id : undefined;
  const base = audienceWhere(id, "filter" in parsed.data ? parsed.data.filter : {}, { ownerId });
  const where = "leadIds" in parsed.data ? { AND: [base, { id: { in: parsed.data.leadIds } }] } : base;
  const leads = await prisma.lead.findMany({ where, select: { id: true }, take: MAX_BULK, orderBy: { createdAt: "desc" } });

  const startAt = sequence.startAt && sequence.startAt > new Date() ? sequence.startAt : new Date();
  const result = await prisma.sequenceEnrollment.createMany({
    data: leads.map((l) => ({ sequenceId: id, leadId: l.id, ownerId: session.user.id, scheduledAt: startAt })),
    skipDuplicates: true,
  });
  return NextResponse.json({ enrolled: result.count });
}
