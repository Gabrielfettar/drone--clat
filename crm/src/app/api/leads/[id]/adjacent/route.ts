import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { auth } from "@/lib/auth";
import { can } from "@/lib/permissions";
import type { Role } from "@prisma/client";

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await auth();
    if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const role = session.user.role as Role;
    if (!can(role, "lead.read.assigned")) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

    const { id } = await params;
    const url = new URL(req.url);
    const q = url.searchParams.get("q")?.trim() ?? "";
    const status = url.searchParams.get("status")?.trim();
    const region = url.searchParams.get("region")?.trim();

    const where: any = {};
    if (q) {
      where.OR = [
        { firstName: { contains: q, mode: "insensitive" } },
        { lastName: { contains: q, mode: "insensitive" } },
        { email: { contains: q, mode: "insensitive" } },
        { phone: { contains: q, mode: "insensitive" } },
        { companyName: { contains: q, mode: "insensitive" } },
        { hospital: { contains: q, mode: "insensitive" } },
        { specialty: { contains: q, mode: "insensitive" } },
        { city: { contains: q, mode: "insensitive" } },
        { region: { contains: q, mode: "insensitive" } },
      ];
    }
    if (status && status !== "all") where.status = status as any;
    if (region && region !== "all") where.region = region;
    if (role === "SALES" && session.user.id) where.ownerId = session.user.id;

    const leads = await prisma.lead.findMany({
      where,
      orderBy: [{ updatedAt: "desc" }],
      select: { id: true, firstName: true, lastName: true },
    });

    const idx = leads.findIndex((l) => l.id === id);
    const prev = idx > 0 ? leads[idx - 1] : null;
    const next = idx >= 0 && idx < leads.length - 1 ? leads[idx + 1] : null;

    return NextResponse.json({ prev, next, total: leads.length });
  } catch (error: any) {
    console.error("Lead adjacent error:", error);
    return NextResponse.json({ error: error?.message || "Unknown error" }, { status: 500 });
  }
}
