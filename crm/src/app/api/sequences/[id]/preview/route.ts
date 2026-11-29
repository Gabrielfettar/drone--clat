import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { campaignActor, campaignReview, campaignSample } from "@/lib/campaign-review";
import { apiHandler, ApiError } from "@/lib/api-helpers";

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return apiHandler(async () => {
    const actor = await campaignActor();
    const { id } = await params;
    const sequence = await prisma.sequence.findFirst({ where: { id, ownerId: actor.id } });
    if (!sequence) throw new ApiError("Campagne introuvable", 404);
    const url = new URL(req.url);
    const index = z.coerce.number().int().min(0).max(19).parse(url.searchParams.get("step") ?? 0);
    const review = await campaignReview(sequence);
    const account = url.searchParams.get("accountId") ? review.accounts.find((a) => a.id === url.searchParams.get("accountId")) : review.accounts[0];
    if (!account) throw new ApiError("Choisissez et enregistrez une boîte d’envoi pour voir le rendu", 400);
    const user = await prisma.user.findUnique({ where: { id: actor.id }, select: { email: true } });
    return NextResponse.json({ ...campaignSample(sequence, account, index), hash: review.hash, tested: sequence.testedHash === review.hash, approved: review.valid, testRecipient: user?.email ?? "", accountId: account.id }, { headers: { "Cache-Control": "no-store" } });
  });
}
