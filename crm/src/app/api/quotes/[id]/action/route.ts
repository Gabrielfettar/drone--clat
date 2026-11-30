import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { apiBody, apiHandler, ApiError } from "@/lib/api-helpers";
import { loadQuoteForUser } from "@/lib/quote-route";
import { acceptQuote, afterSent, createInterventionFromQuote, duplicateQuote, sendBlockers } from "@/lib/quotes";
import { logAudit } from "@/lib/audit";

export const runtime = "nodejs";

const schema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("mark-sent") }),                       // remis en main propre, envoyé hors CRM
  z.object({ action: z.literal("accept"), name: z.string().trim().min(2).max(200) }), // accord reçu par téléphone, papier…
  z.object({ action: z.literal("decline"), reason: z.string().trim().max(500).optional() }),
  z.object({ action: z.literal("cancel") }),
  z.object({ action: z.literal("duplicate") }),
  z.object({ action: z.literal("create-intervention") }),
]);

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return apiHandler(async () => {
    const { quote, userId } = await loadQuoteForUser((await params).id, "quote.write");
    const input = schema.parse(await apiBody(req));
    switch (input.action) {
      case "mark-sent": {
        if (quote.status !== "DRAFT") throw new ApiError("Seul un brouillon peut être marqué envoyé.", 409);
        const blockers = await sendBlockers(quote.id);
        if (blockers.length) throw new ApiError(`Impossible : ${blockers.join(" · ")}`, 422);
        const updated = await prisma.quote.update({ where: { id: quote.id }, data: { status: "SENT", sentAt: new Date() } });
        await afterSent(updated, userId, "remis hors CRM");
        return NextResponse.json({ ok: true });
      }
      case "accept": {
        if (quote.status !== "SENT") throw new ApiError("Seul un devis envoyé peut être accepté.", 409);
        const r = await acceptQuote(quote, { name: input.name, actorId: userId, channel: "noté par l'équipe" });
        await logAudit({ userId, action: "quote.accept", entityType: "Quote", entityId: quote.id, metadata: { number: quote.number, name: input.name } });
        return NextResponse.json({ ok: true, interventionId: r.intervention?.id ?? null });
      }
      case "decline": {
        if (quote.status !== "SENT") throw new ApiError("Seul un devis envoyé peut être refusé.", 409);
        await prisma.quote.update({ where: { id: quote.id }, data: { status: "DECLINED", declinedAt: new Date(), declineReason: input.reason || null } });
        if (quote.leadId) await prisma.activity.create({ data: { type: "SYSTEM", title: `Devis ${quote.number} refusé`, description: input.reason || null, leadId: quote.leadId, dealId: quote.dealId, userId } });
        return NextResponse.json({ ok: true });
      }
      case "cancel": {
        if (!["DRAFT", "SENT"].includes(quote.status)) throw new ApiError("Ce devis ne peut pas être annulé.", 409);
        await prisma.quote.update({ where: { id: quote.id }, data: { status: "CANCELED" } });
        if (quote.leadId) await prisma.activity.create({ data: { type: "SYSTEM", title: `Devis ${quote.number} annulé`, leadId: quote.leadId, dealId: quote.dealId, userId } });
        await logAudit({ userId, action: "quote.cancel", entityType: "Quote", entityId: quote.id, metadata: { number: quote.number } });
        return NextResponse.json({ ok: true });
      }
      case "duplicate": {
        const copy = await duplicateQuote(quote, userId);
        return NextResponse.json({ ok: true, id: copy.id });
      }
      case "create-intervention": {
        if (quote.status !== "ACCEPTED") throw new ApiError("Le chantier se crée depuis un devis accepté.", 409);
        const i = await createInterventionFromQuote(quote, userId);
        return NextResponse.json({ ok: true, interventionId: i.id });
      }
    }
  });
}
