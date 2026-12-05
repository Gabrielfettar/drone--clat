import { NextResponse } from "next/server";
import { can } from "@/lib/permissions";
import { logAudit } from "@/lib/audit";
import { apiHandler, ApiError } from "@/lib/api-helpers";
import { requireUser } from "@/lib/session-guard";
import { createDocument, readUpload, scopeOf } from "@/lib/compliance";

export const runtime = "nodejs";

/**
 * Dépôt d'un document par le bureau (validé d'office).
 * Conformité (entreprise, pilotes, drones) : secrétariat et administrateurs.
 * Documents d'un client ou d'un chantier : aussi les commerciaux et techniciens.
 */
export async function POST(req: Request) {
  return apiHandler(async () => {
    const me = await requireUser();
    const { fields, upload } = await readUpload(req);
    const scope = scopeOf(fields);
    const allowed = can(me.role, "compliance.manage") || ((scope === "CLIENT" || scope === "INTERVENTION") && can(me.role, "lead.update"));
    if (!allowed) throw new ApiError("Accès refusé", 403);
    const doc = await createDocument({ fields, upload, status: "VALID", uploadedById: me.id });
    await logAudit({ userId: me.id, action: "document.create", entityType: "ComplianceDocument", entityId: doc.id, metadata: { kind: doc.kind, scope } });
    return NextResponse.json(doc, { status: 201 });
  });
}
