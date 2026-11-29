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
    const sector = url.searchParams.get("sector")?.trim();

    const where: any = {};
    const andClauses: any[] = [];

    if (q) {
      andClauses.push({
        OR: [
          { name: { contains: q, mode: "insensitive" } },
          { sector: { contains: q, mode: "insensitive" } },
          { city: { contains: q, mode: "insensitive" } },
          { region: { contains: q, mode: "insensitive" } },
          { description: { contains: q, mode: "insensitive" } },
          { siren: { contains: q, mode: "insensitive" } },
          { leads: { some: { OR: [
            { firstName: { contains: q, mode: "insensitive" } },
            { lastName: { contains: q, mode: "insensitive" } },
            { specialty: { contains: q, mode: "insensitive" } },
            { phone: { contains: q, mode: "insensitive" } },
          ]}}},
        ],
      });
    }
    if (status && status !== "all") {
      andClauses.push({ leads: { some: { status: status as any } } });
    }
    if (sector && sector !== "all") {
      andClauses.push({ sector: { contains: sector, mode: "insensitive" } });
    }
    if (region && region !== "all") {
      andClauses.push({ region });
    }
    if (role === "SALES" && session.user.id) {
      andClauses.push({ ownerId: session.user.id });
    }
    if (andClauses.length > 0) where.AND = andClauses;

    const companies = await prisma.company.findMany({
      where,
      orderBy: [{ updatedAt: "desc" }],
      select: { id: true, name: true },
    });

    const idx = companies.findIndex((c) => c.id === id);
    const prev = idx > 0 ? companies[idx - 1] : null;
    const next = idx >= 0 && idx < companies.length - 1 ? companies[idx + 1] : null;

    return NextResponse.json({ prev, next, total: companies.length });
  } catch (error: any) {
    console.error("Company adjacent error:", error);
    return NextResponse.json({ error: error?.message || "Unknown error" }, { status: 500 });
  }
}
