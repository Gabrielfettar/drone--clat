import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { can } from "@/lib/permissions";
import { logAudit } from "@/lib/audit";
import { apiBody, apiHandler, ApiError } from "@/lib/api-helpers";
import { requireUser } from "@/lib/session-guard";
import { archiveSuperseded, DOC_LIST_SELECT } from "@/lib/compliance";

const patch = z.object({
  action: z.enum(["validate", "reject", "archive", "restore"]).optional(),
  rejectReason: z.string().trim().max(300).optional(),
  title: z.string().trim().min(1).max(200).optional(),
  reference: z.string().trim().max(120).nullable().optional(),
  issuer: z.string().trim().max(160).nullable().optional(),
  issuedAt: z.string().datetime({ offset: true }).nullable().optional(),
  expiresAt: z.string().datetime({ offset: true }).nullable().optional(),
  visibleToClient: z.boolean().optional(),
  visibleToTeam: z.boolean().optional(),
  notes: z.string().max(4000).nullable().optional(),
}).strict();

/** Vérifier, refuser, archiver ou corriger un document. */
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return apiHandler(async () => {
    const me = await requireUser();
    const { id } = await params;
    const doc = await prisma.complianceDocument.findUnique({ where: { id }, select: { id: true, scope: true, kind: true, userId: true, droneId: true, leadId: true, interventionId: true, expiresAt: true } });
    if (!doc) throw new ApiError("Document introuvable", 404);
    const allowed = can(me.role, "compliance.manage") || ((doc.scope === "CLIENT" || doc.scope === "INTERVENTION") && can(me.role, "lead.update"));
    if (!allowed) throw new ApiError("Accès refusé", 403);
    const b = patch.parse(await apiBody(req));
    const data: Record<string, unknown> = {};
    for (const k of ["title", "reference", "issuer", "visibleToClient", "visibleToTeam", "notes"] as const) if (b[k] !== undefined) data[k] = b[k];
    if (b.issuedAt !== undefined) data.issuedAt = b.issuedAt ? new Date(b.issuedAt) : null;
    if (b.expiresAt !== undefined) { data.expiresAt = b.expiresAt ? new Date(b.expiresAt) : null; data.alertStage = 0; }
    if (b.action === "validate") Object.assign(data, { status: "VALID", rejectReason: null, reviewedById: me.id, reviewedAt: new Date() });
    if (b.action === "reject") Object.assign(data, { status: "REJECTED", rejectReason: b.rejectReason || "Document à refaire", reviewedById: me.id, reviewedAt: new Date() });
    if (b.action === "archive") data.status = "ARCHIVED";
    if (b.action === "restore") data.status = "VALID";
    const updated = await prisma.complianceDocument.update({ where: { id }, data, select: DOC_LIST_SELECT });
    if (b.action === "validate") await archiveSuperseded({ ...doc });
    await logAudit({ userId: me.id, action: `document.${b.action ?? "update"}`, entityType: "ComplianceDocument", entityId: id, metadata: { fields: Object.keys(b) } });
    return NextResponse.json(updated);
  });
}

/** Suppression définitive : administrateurs seulement (sinon, archiver). */
export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  return apiHandler(async () => {
    const me = await requireUser("settings.write");
    const { id } = await params;
    await prisma.complianceDocument.delete({ where: { id } }).catch(() => { throw new ApiError("Document introuvable", 404); });
    await logAudit({ userId: me.id, action: "document.delete", entityType: "ComplianceDocument", entityId: id });
    return NextResponse.json({ ok: true });
  });
}
