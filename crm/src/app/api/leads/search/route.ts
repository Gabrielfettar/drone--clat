import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { auth } from "@/lib/auth";
import { can } from "@/lib/permissions";
import type { Role } from "@prisma/client";

export async function GET(req: Request) {
  try {
    const session = await auth();
    if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const role = session.user.role as Role;
    if (!can(role, "lead.read.assigned")) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

    const url = new URL(req.url);
    const q = url.searchParams.get("q")?.trim() ?? "";

    if (!q || q.length < 2) {
      return NextResponse.json({ leads: [] });
    }

    const pattern = `%${q}%`;
    const digits = q.replace(/\D/g, "");
    const phonePattern = digits ? `%${digits}%` : null;
    const hasDigits = digits.length > 0;

    const conditions = [
      `"firstName" ILIKE $1`,
      `"lastName" ILIKE $1`,
      `"email" ILIKE $1`,
      `"hospital" ILIKE $1`,
      `"specialty" ILIKE $1`,
      `"city" ILIKE $1`,
      `"region" ILIKE $1`,
      `"rppsNumber" ILIKE $1`,
      `"notes" ILIKE $1`,
    ];
    const values: (string | number)[] = [pattern];

    if (hasDigits) {
      conditions.push(`regexp_replace("phone", '\\D', '', 'g') ILIKE $2`);
      values.push(phonePattern!);
    }

    const ownerCondition = role === "SALES" ? `"ownerId" = $${values.length + 1}` : "";
    if (role === "SALES") values.push(session.user.id as string);

    const where = `(${conditions.join(" OR ")})${ownerCondition ? ` AND ${ownerCondition}` : ""}`;

    const leads = await prisma.$queryRawUnsafe<Array<{
      id: string;
      firstName: string | null;
      lastName: string | null;
      email: string | null;
      phone: string | null;
      hospital: string | null;
      specialty: string | null;
      city: string | null;
      status: string;
    }>>(`
      SELECT id, "firstName", "lastName", email, phone, hospital, specialty, city, status
      FROM "Lead"
      WHERE ${where}
      ORDER BY "updatedAt" DESC
      LIMIT 10
    `, ...values);

    return NextResponse.json({ leads, query: q });
  } catch (error: any) {
    console.error("Search error:", error);
    return NextResponse.json({ 
      error: "Search failed", 
      message: error?.message || "Unknown error",
      leads: [] 
    }, { status: 500 });
  }
}
