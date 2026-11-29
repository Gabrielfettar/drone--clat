import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { logAudit } from "@/lib/audit";
import { getNafSector, nafDivision } from "@/lib/naf-sectors";
import type { Role } from "@prisma/client";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NAF_LIKE_RE = /^\d{2,4}[a-zA-Z]?$/;

function looksLikeNaf(value?: string | null): string | null {
  if (!value) return null;
  const trimmed = value.trim().replace(/\s/g, "");
  return NAF_LIKE_RE.test(trimmed) ? trimmed : null;
}

/**
 * Admin-only: parcourt toutes les entreprises et enrichit les champs
 * `naf` / `nafSector` depuis le champ `sector` quand celui-ci ressemble
 * à un code NAF. Safe à relancer (idempotent).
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

  const companies = await prisma.company.findMany({
    where: {
      OR: [
        { naf: null },
        { nafSector: null },
      ],
    },
    select: { id: true, sector: true, naf: true },
  });

  let updated = 0;
  const updates: { id: string; naf: string; nafSector: string }[] = [];

  for (const c of companies) {
    const naf = c.naf || looksLikeNaf(c.sector);
    if (!naf || !nafDivision(naf)) continue;
    const nafSector = getNafSector(naf);
    if (!nafSector) continue;
    updates.push({ id: c.id, naf, nafSector });
  }

  if (!dryRun && updates.length) {
    await prisma.$transaction(
      updates.map((u) =>
        prisma.company.update({
          where: { id: u.id },
          data: { naf: u.naf, nafSector: u.nafSector },
        })
      )
    );
  }

  updated = updates.length;

  await logAudit({
    userId: session.user.id,
    action: "admin.backfill_naf_sectors",
    entityType: "Company",
    metadata: { scanned: companies.length, updated, dryRun },
  });

  return NextResponse.json({ ok: true, dryRun, scanned: companies.length, updated });
}
