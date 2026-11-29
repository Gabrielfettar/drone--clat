import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { logAudit } from "@/lib/audit";
import { backfillCompaniesFromHospitals } from "@/lib/company-sync";
import type { Role } from "@prisma/client";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Admin-only: scan all leads with a `hospital` field and ensure each
 * one is linked to a Company (case-insensitive match). Creates missing
 * companies. Safe to re-run (idempotent).
 *
 * Body (optional): { dryRun?: boolean }
 */
export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const role = session.user.role as Role;
  if (role !== "SUPER_ADMIN" && role !== "ADMIN") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  let dryRun = false;
  try {
    const body = await req.json();
    dryRun = !!body?.dryRun;
  } catch {
    /* no body is fine */
  }

  const result = await backfillCompaniesFromHospitals({
    ownerId: session.user.id,
    dryRun,
  });

  await logAudit({
    userId: session.user.id,
    action: "admin.backfill_companies",
    entityType: "Company",
    metadata: { ...result, dryRun },
  });

  return NextResponse.json({ ok: true, dryRun, ...result });
}
