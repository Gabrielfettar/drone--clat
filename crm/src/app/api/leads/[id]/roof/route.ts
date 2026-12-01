import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { auth } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { logAudit } from "@/lib/audit";
import { estimateRoof, roofView, updateRoofChoices } from "@/lib/roof-estimate";
import type { Role } from "@prisma/client";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/** Prospect accessible en écriture (un commercial ne voit que les siens). */
async function access(id: string) {
  const session = await auth();
  if (!session?.user) return { error: NextResponse.json({ error: "Non autorisé" }, { status: 401 }) };
  const role = session.user.role as Role;
  if (!can(role, "lead.update") || !can(role, "quote.write")) return { error: NextResponse.json({ error: "Accès refusé" }, { status: 403 }) };
  const lead = await prisma.lead.findFirst({ where: { id, ...(role === "SALES" ? { ownerId: session.user.id } : {}) }, select: { id: true } });
  if (!lead) return { error: NextResponse.json({ error: "Prospect introuvable" }, { status: 404 }) };
  return { userId: session.user.id };
}

const view = roofView;

/** Lance (ou relance) le calcul : bâtiment IGN, pente, itinéraire, Google si configuré. */
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const a = await access(id);
  if ("error" in a) return a.error;
  try {
    await estimateRoof(id, { keepChoices: true });
  } catch (e) {
    return NextResponse.json({ error: `Calcul impossible : ${(e as Error).message}` }, { status: 502 });
  }
  await logAudit({ userId: a.userId, action: "roof.estimate", entityType: "lead", entityId: id });
  return NextResponse.json(await view(id));
}

const patch = z.object({
  included: z.array(z.string().max(80)).max(40).optional(),
  pitchOverride: z.number().min(0).max(60).nullable().optional(),
  surfaceOverride: z.number().int().min(1).max(100000).nullable().optional(),
  applyToLead: z.boolean().optional(),
}).strict();

/** Choix manuels (bâtiments comptés, pente, surface) et report de la surface sur la fiche. */
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const a = await access(id);
  if ("error" in a) return a.error;
  const parsed = patch.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Requête invalide" }, { status: 400 });
  const { applyToLead, ...choices } = parsed.data;
  try {
    if (Object.keys(choices).length) await updateRoofChoices(id, choices);
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 409 });
  }
  const v = await view(id);
  if (applyToLead && v?.summary.roofM2) {
    await prisma.lead.update({ where: { id }, data: { surfaceM2: Math.round(v.summary.roofM2) } });
    await logAudit({ userId: a.userId, action: "roof.apply_surface", entityType: "lead", entityId: id, metadata: { surfaceM2: Math.round(v.summary.roofM2) } });
  }
  return NextResponse.json(v);
}
