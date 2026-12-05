import { NextResponse } from "next/server";
import { logAudit } from "@/lib/audit";
import { apiHandler, ApiError } from "@/lib/api-helpers";
import { requireUser } from "@/lib/session-guard";
import { clientLeadOf, createDocument, readUpload } from "@/lib/compliance";
import { findKind } from "@/lib/compliance-catalog";
import { notifyTeam } from "@/lib/client-space";

export const runtime = "nodejs";

/** Le client dépose un document (attestation TVA, accord du syndic, photos…) : à vérifier par l'équipe. */
export async function POST(req: Request) {
  return apiHandler(async () => {
    const me = await requireUser("space.client");
    const leadId = await clientLeadOf(me.id);
    const { fields, upload } = await readUpload(req);
    const kind = findKind(fields.kind);
    if (!kind || kind.scope !== "CLIENT" || !kind.selfUpload) throw new ApiError("Type de document non proposé");
    if (!upload) throw new ApiError("Joignez le fichier (photo ou PDF)");
    const doc = await createDocument({
      fields: { ...fields, leadId, userId: null, droneId: null, interventionId: null, visibleToClient: true, visibleToTeam: false, expiresAt: null },
      upload, status: "PENDING", uploadedById: me.id,
    });
    await notifyTeam(leadId, `Vérifier le document déposé par le client : ${doc.title}`, "Déposé depuis l'espace client. Fiche → Documents.", me.id, `doc-review:${doc.id}`);
    await logAudit({ userId: me.id, action: "document.client_upload", entityType: "ComplianceDocument", entityId: doc.id, metadata: { kind: kind.id } });
    return NextResponse.json(doc, { status: 201 });
  });
}
