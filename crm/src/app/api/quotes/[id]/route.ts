import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { apiBody, apiHandler, ApiError } from "@/lib/api-helpers";
import { loadQuoteForUser } from "@/lib/quote-route";
import { quoteInput, updateDraft } from "@/lib/quotes";
import { logAudit } from "@/lib/audit";

export const runtime = "nodejs";
type Ctx = { params: Promise<{ id: string }> };

/** Modifie un brouillon (les devis envoyés sont figés : faire une nouvelle version). */
export async function PATCH(req: Request, { params }: Ctx) {
  return apiHandler(async () => {
    const { quote } = await loadQuoteForUser((await params).id, "quote.write");
    if (quote.status !== "DRAFT") throw new ApiError("Ce devis a été envoyé : créez une nouvelle version pour le modifier.", 409);
    const input = quoteInput.parse(await apiBody(req));
    const updated = await updateDraft(quote, input);
    return NextResponse.json(updated);
  });
}

/** Supprime un brouillon jamais envoyé. */
export async function DELETE(_req: Request, { params }: Ctx) {
  return apiHandler(async () => {
    const { quote, userId } = await loadQuoteForUser((await params).id, "quote.write");
    if (quote.status !== "DRAFT" || quote.sentAt) throw new ApiError("Seul un brouillon jamais envoyé peut être supprimé ; sinon, annulez-le.", 409);
    await prisma.quote.delete({ where: { id: quote.id } });
    await logAudit({ userId, action: "quote.delete", entityType: "Quote", entityId: quote.id, metadata: { number: quote.number } });
    return NextResponse.json({ ok: true });
  });
}
