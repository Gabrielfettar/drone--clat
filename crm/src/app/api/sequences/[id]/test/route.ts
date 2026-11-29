import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { campaignActor, campaignReview, campaignSample } from "@/lib/campaign-review";
import { sendFromAccount } from "@/lib/outreach-providers";
import { apiHandler, apiBody, ApiError } from "@/lib/api-helpers";
import { logAudit } from "@/lib/audit";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return apiHandler(async () => {
    const actor = await campaignActor();
    const { id } = await params;
    const body = z.object({ step: z.number().int().min(0).max(19), accountId: z.string().max(64), hash: z.string().length(64), confirmed: z.literal(true) }).strict().parse(await apiBody(req));
    const sequence = await prisma.sequence.findFirst({ where: { id, ownerId: actor.id } });
    if (!sequence || sequence.status === "ARCHIVED") throw new ApiError("Campagne introuvable", 404);
    const review = await campaignReview(sequence);
    if (body.hash !== review.hash) throw new ApiError("La campagne a changé. Rechargez l’aperçu avant le test.", 409);
    const account = review.accounts.find((a) => a.id === body.accountId && a.active);
    const user = await prisma.user.findUnique({ where: { id: actor.id }, select: { email: true } });
    if (!account || !user?.email || !z.string().email().safeParse(user.email).success) throw new ApiError("Boîte ou adresse de test indisponible");
    const sample = campaignSample(sequence, account, body.step);
    const now = new Date();
    const claimed = await prisma.sequence.updateMany({ where: { id, updatedAt: sequence.updatedAt, OR: [{ testedAt: null }, { testedAt: { lt: new Date(now.getTime() - 60_000) } }] }, data: { testedAt: now, testedHash: null } });
    if (!claimed.count) throw new ApiError("Attendez une minute entre deux tests et rechargez l’aperçu si la campagne a changé.", 429);
    const result = await sendFromAccount(account, { to: user.email, subject: `[TEST] ${sample.subject}`, text: sample.text, html: sample.html });
    if (!result.ok) throw new ApiError(result.error ?? "Envoi test impossible", 502);
    const current = await prisma.sequence.findUnique({ where: { id } });
    if (current && (await campaignReview(current)).hash === review.hash) await prisma.sequence.updateMany({ where: { id, updatedAt: current.updatedAt, testedAt: now }, data: { testedHash: review.hash } });
    await logAudit({ userId: actor.id, action: "campaign.test", entityType: "Sequence", entityId: id, metadata: { step: body.step, accountId: account.id } });
    return NextResponse.json({ ok: true, recipient: user.email });
  });
}
