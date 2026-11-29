import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { auth } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { logAudit } from "@/lib/audit";
import { apiBody, apiHandler, ApiError } from "@/lib/api-helpers";
import { afterStatusChange } from "@/lib/interventions";
import { assignedTo } from "@/lib/team";
import type { Prisma, Role } from "@prisma/client";

const url = z.string().trim().max(1000).refine((v) => !v || /^https:\/\//.test(v), "Lien https:// attendu").optional();
const input = z.object({
  status: z.enum(["IN_PROGRESS", "DONE"]).optional(),
  fieldReport: z.string().max(10_000).optional(),
  beforePhotosUrl: url,
  afterPhotosUrl: url,
}).strict();

/** Ce que l'équipe sur place peut mettre à jour sur un chantier qui lui est confié. */
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return apiHandler(async () => {
    const session = await auth();
    if (!session?.user) throw new ApiError("Connexion requise", 401);
    if (!can(session.user.role as Role, "intervention.self")) throw new ApiError("Accès refusé", 403);
    const { id } = await params;
    const before = await prisma.intervention.findFirst({ where: { id, ...assignedTo(session.user.id) } });
    if (!before) throw new ApiError("Chantier introuvable", 404);
    if (["CANCELED", "INVOICED", "PAID"].includes(before.status)) throw new ApiError("Ce chantier est clos");
    const b = input.parse(await apiBody(req));
    const data: Prisma.InterventionUpdateInput = {};
    if (b.fieldReport !== undefined) data.fieldReport = b.fieldReport.trim() || null;
    if (b.beforePhotosUrl !== undefined) data.beforePhotosUrl = b.beforePhotosUrl || null;
    if (b.afterPhotosUrl !== undefined) data.afterPhotosUrl = b.afterPhotosUrl || null;
    if (b.status && b.status !== before.status) {
      data.status = b.status;
      if (b.status === "IN_PROGRESS" && !before.startedAt) data.startedAt = new Date();
    }
    const updated = await prisma.intervention.update({ where: { id }, data });
    await afterStatusChange(updated, before.status, session.user.id);
    await logAudit({ userId: session.user.id, action: "intervention.field_update", entityType: "Intervention", entityId: id, metadata: { fields: Object.keys(b) } });
    return NextResponse.json({ ok: true, status: updated.status });
  });
}
