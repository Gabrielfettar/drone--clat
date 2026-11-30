import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { apiBody, apiHandler, ApiError } from "@/lib/api-helpers";
import { acceptQuote } from "@/lib/quotes";
import { isExpired } from "@/lib/quote-math";

export const runtime = "nodejs";

const schema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("accept"), name: z.string().trim().min(2, "Indiquez votre nom").max(200), consent: z.literal(true) }),
  z.object({ action: z.literal("decline"), reason: z.string().trim().max(500).optional() }),
]);

/** Réponse du client depuis la page publique du devis (lien secret reçu par e-mail). */
export async function POST(req: Request, { params }: { params: Promise<{ token: string }> }) {
  return apiHandler(async () => {
    const token = (await params).token;
    if (!/^[A-Za-z0-9_-]{20,64}$/.test(token)) throw new ApiError("Devis introuvable", 404);
    const quote = await prisma.quote.findUnique({ where: { publicToken: token } });
    if (!quote || quote.status === "DRAFT") throw new ApiError("Devis introuvable", 404);
    if (quote.status !== "SENT") throw new ApiError("Ce devis a déjà reçu une réponse ou n'est plus valable.", 409);
    if (isExpired(quote.validUntil)) throw new ApiError("La date de validité de ce devis est dépassée : contactez-nous pour une mise à jour.", 410);
    const input = schema.parse(await apiBody(req, 16_000));
    const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || null;
    if (input.action === "accept") {
      await acceptQuote(quote, { name: input.name, ip, channel: "en ligne par le client" });
      return NextResponse.json({ ok: true, status: "ACCEPTED" });
    }
    await prisma.quote.update({ where: { id: quote.id }, data: { status: "DECLINED", declinedAt: new Date(), declineReason: input.reason || null } });
    if (quote.leadId) {
      await prisma.activity.create({ data: { type: "SYSTEM", title: `Devis ${quote.number} refusé en ligne par le client`, description: input.reason || null, leadId: quote.leadId, dealId: quote.dealId } });
      await prisma.task.create({ data: { title: `Devis ${quote.number} refusé : comprendre pourquoi`, description: input.reason || null, priority: "MEDIUM", dueAt: new Date(Date.now() + 86_400_000), leadId: quote.leadId, dealId: quote.dealId, ownerId: quote.ownerId } });
    }
    return NextResponse.json({ ok: true, status: "DECLINED" });
  });
}
