import { prisma } from "@/lib/db";
import { quotePdf } from "@/lib/quote-pdf";

export const runtime = "nodejs";

/** PDF du devis pour le client (lien secret). Les brouillons ne sont jamais servis. */
export async function GET(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  const token = (await params).token;
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(token)) return new Response("Introuvable", { status: 404 });
  const quote = await prisma.quote.findUnique({ where: { publicToken: token }, include: { lines: true } });
  if (!quote || quote.status === "DRAFT") return new Response("Introuvable", { status: 404 });
  const pdf = await quotePdf(quote);
  return new Response(new Uint8Array(pdf), {
    headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="Devis-${quote.number}.pdf"`, "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex" },
  });
}
