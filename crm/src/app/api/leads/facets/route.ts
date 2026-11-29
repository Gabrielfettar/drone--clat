import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { auth } from "@/lib/auth";

export async function GET() {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const [specialties, regions, cities] = await Promise.all([
      prisma.lead.findMany({
        where: { specialty: { not: null } },
        select: { specialty: true },
        distinct: ["specialty"],
        orderBy: { specialty: "asc" },
      }),
      prisma.lead.findMany({
        where: { region: { not: null } },
        select: { region: true },
        distinct: ["region"],
        orderBy: { region: "asc" },
      }),
      prisma.lead.findMany({
        where: { city: { not: null } },
        select: { city: true },
        distinct: ["city"],
        orderBy: { city: "asc" },
      }),
    ]);

    return NextResponse.json({
      specialties: specialties.map((r) => r.specialty).filter(Boolean),
      regions: regions.map((r) => r.region).filter(Boolean),
      cities: cities.map((r) => r.city).filter(Boolean),
    });
  } catch {
    return NextResponse.json({ specialties: [], regions: [], cities: [] });
  }
}
