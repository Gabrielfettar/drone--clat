import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { logAudit } from "@/lib/audit";
import { apiHandler, ApiError } from "@/lib/api-helpers";
import { requireUser } from "@/lib/session-guard";
import { complianceOwnerId, createDocument, readUpload } from "@/lib/compliance";
import { findKind, kindLabel } from "@/lib/compliance-catalog";

export const runtime = "nodejs";

/** Un pilote dépose un de ses documents (brevet, Certibiocide, attestation…) : à vérifier par le bureau. */
export async function POST(req: Request) {
  return apiHandler(async () => {
    const me = await requireUser("intervention.self");
    const { fields, upload } = await readUpload(req);
    const kind = findKind(fields.kind);
    if (!kind || kind.scope !== "PERSON" || !kind.selfUpload) throw new ApiError("Ce document se dépose par le bureau");
    if (!upload) throw new ApiError("Joignez le fichier (photo ou PDF)");
    const doc = await createDocument({
      fields: { ...fields, userId: me.id, droneId: null, leadId: null, interventionId: null, visibleToClient: false, visibleToTeam: false },
      upload, status: "PENDING", uploadedById: me.id,
    });
    const ownerId = await complianceOwnerId();
    if (ownerId) await prisma.task.create({ data: { title: `Vérifier : ${kindLabel(kind.id)} (${me.name ?? "pilote"})`, description: "Document déposé depuis l'espace pilote. Ouvrir Conformité → À vérifier.", priority: "MEDIUM", dueAt: new Date(Date.now() + 86_400_000), ownerId, creatorId: me.id, externalId: `doc-review:${doc.id}` } }).catch(() => {});
    await logAudit({ userId: me.id, action: "document.self_upload", entityType: "ComplianceDocument", entityId: doc.id, metadata: { kind: kind.id } });
    return NextResponse.json(doc, { status: 201 });
  });
}
