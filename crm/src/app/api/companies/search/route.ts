import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { auth } from "@/lib/auth";
import { can } from "@/lib/permissions";
import type { Role } from "@prisma/client";

export async function GET(req: Request) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!can(session.user.role as Role, "company.read")) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const url = new URL(req.url);
  const q = url.searchParams.get("q")?.trim() ?? "";
  if (q.length < 2) return NextResponse.json({ companies: [] });

  const companies = await prisma.company.findMany({
    where: {
      OR: [
        { name:   { contains: q, mode: "insensitive" } },
        { sector: { contains: q, mode: "insensitive" } },
        { naf: { contains: q, mode: "insensitive" } },
        { nafSector: { contains: q, mode: "insensitive" } },
        { city:   { contains: q, mode: "insensitive" } },
        { region: { contains: q, mode: "insensitive" } },
        { siren: { contains: q, mode: "insensitive" } },
        { leads: { some: { OR: [
          { firstName: { contains: q, mode: "insensitive" } },
          { lastName:  { contains: q, mode: "insensitive" } },
          { specialty: { contains: q, mode: "insensitive" } },
          { phone: { contains: q, mode: "insensitive" } },
        ]}}},
      ],
    },
    take: 8,
    orderBy: { updatedAt: "desc" },
    select: {
      id: true,
      name: true,
      sector: true,
      city: true,
      region: true,
      siren: true,
      _count: { select: { leads: true } },
    },
  });

  return NextResponse.json({ companies });
}
