import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";

/** Latest inbound-lead events for the topbar bell. */
export async function GET() {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const items = await prisma.activity.findMany({
    where: { type: "SYSTEM", metadata: { path: ["inbound"], equals: true } },
    orderBy: { createdAt: "desc" },
    take: 15,
    select: { id: true, title: true, createdAt: true, leadId: true },
  });
  return NextResponse.json(items);
}
