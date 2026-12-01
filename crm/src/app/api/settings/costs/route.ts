import { NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { logAudit } from "@/lib/audit";
import { costSettings, saveCostSettings } from "@/lib/roof-estimate";
import type { Role } from "@prisma/client";

export const dynamic = "force-dynamic";

const n = z.union([z.number(), z.string().max(20), z.null()]).optional();
const schema = z.object({
  vertPricePerL: n, bleuPricePerL: n, hydrofuge: z.enum(["none", "mix", "nextDay"]).optional(),
  costPerKm: n, pilotHalfDay: n, pilotFullDay: n, helperHalfDay: n, helperFullDay: n,
  productivityM2PerHour: n, setupMinutes: n, halfDayHours: n, fullDayHours: n,
  fixedPerJob: n, coefficient: n, defaultPitchDeg: n,
}).strict();

export async function GET() {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });
  if (!can(session.user.role as Role, "quote.write")) return NextResponse.json({ error: "Accès refusé" }, { status: 403 });
  return NextResponse.json(await costSettings());
}

/** Enregistre les tarifs du coût de revient (Réglages → Coûts de revient). */
export async function PUT(req: Request) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });
  if (!can(session.user.role as Role, "settings.write")) return NextResponse.json({ error: "Accès refusé" }, { status: 403 });
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Valeurs invalides" }, { status: 400 });
  const saved = await saveCostSettings({ ...(await costSettings()), ...parsed.data });
  await logAudit({ userId: session.user.id, action: "settings.costs", entityType: "settings", entityId: "cost-settings" });
  return NextResponse.json(saved);
}
