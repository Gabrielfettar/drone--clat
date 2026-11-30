import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { apiBody, apiHandler, ApiError } from "@/lib/api-helpers";
import { loadQuoteForUser } from "@/lib/quote-route";
import { afterSent, sendBlockers } from "@/lib/quotes";
import { emailQuote } from "@/lib/quote-email";

export const runtime = "nodejs";
export const maxDuration = 60;

/** Envoie le devis par e-mail au client (PDF joint + lien d'acceptation), puis le fige. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return apiHandler(async () => {
    const { quote, userId } = await loadQuoteForUser((await params).id, "quote.write");
    if (!["DRAFT", "SENT"].includes(quote.status)) throw new ApiError("Ce devis ne peut plus être envoyé.", 409);
    const blockers = await sendBlockers(quote.id);
    if (blockers.length) throw new ApiError(`Envoi impossible : ${blockers.join(" · ")}`, 422);
    const body = await apiBody(req).catch(() => ({}));
    const message = typeof body?.message === "string" ? body.message.slice(0, 5000) : null;
    const res = await emailQuote(quote, userId, message);
    if (!res.ok) throw new ApiError(res.error, 502);
    const resend = quote.status === "SENT";
    const updated = await prisma.quote.update({ where: { id: quote.id }, data: { status: "SENT", sentAt: quote.sentAt ?? new Date() } });
    if (!resend) await afterSent(updated, userId, `e-mail depuis ${res.from}`);
    else if (quote.leadId) await prisma.activity.create({ data: { type: "EMAIL", title: `Devis ${quote.number} renvoyé par e-mail`, leadId: quote.leadId, dealId: quote.dealId, userId } });
    return NextResponse.json({ ok: true, from: res.from });
  });
}
