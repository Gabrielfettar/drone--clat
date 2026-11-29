import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { prisma } from "@/lib/db";
import { audienceWhere, parseAudienceSearchParams } from "@/lib/sequence-audience";
import type { Role } from "@prisma/client";

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!can(session.user.role as Role, "call.read")) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const { id } = await params;

  const sequence = await prisma.sequence.findFirst({ where: { id, ownerId: session.user.id }, select: { id: true } });
  if (!sequence) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const where = audienceWhere(id, parseAudienceSearchParams(new URL(req.url).searchParams), {
    ownerId: session.user.role === "SALES" ? session.user.id : undefined,
  });
  const [total, leads] = await Promise.all([
    prisma.lead.count({ where }),
    prisma.lead.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take: 200,
      select: { id: true, firstName: true, lastName: true, companyName: true, email: true, linkedinUrl: true, specialty: true, status: true, city: true },
    }),
  ]);
  return NextResponse.json({ leads, total });
}
