import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { campaignActor, campaignReview } from "@/lib/campaign-review";
import { campaignCanApprove } from "@/lib/campaign-review-core";
import { apiHandler, apiBody, ApiError } from "@/lib/api-helpers";
import { logAudit } from "@/lib/audit";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return apiHandler(async () => {
    const actor = await campaignActor();
    const { id } = await params;
    const { hash } = z.object({ hash: z.string().length(64), confirmed: z.literal(true) }).strict().parse(await apiBody(req));
    const sequence = await prisma.sequence.findFirst({ where: { id, ownerId: actor.id } });
    if (!sequence || sequence.status === "ARCHIVED") throw new ApiError("Campagne introuvable", 404);
    const review = await campaignReview(sequence);
    if (hash !== review.hash || !campaignCanApprove(sequence, hash, review.sendersReady, review.needsEmailTest)) throw new ApiError("Enregistrez et testez la version actuelle avant de la valider.", 409);
    const result = await prisma.sequence.updateMany({ where: { id, updatedAt: sequence.updatedAt, testedHash: hash }, data: { approvedAt: new Date(), approvedHash: hash, status: "ACTIVE" } });
    if (!result.count) throw new ApiError("La campagne a changé. Rechargez la page.", 409);
    await logAudit({ userId: actor.id, action: "campaign.approve_and_launch", entityType: "Sequence", entityId: id });
    return NextResponse.json({ ok: true });
  });
}
