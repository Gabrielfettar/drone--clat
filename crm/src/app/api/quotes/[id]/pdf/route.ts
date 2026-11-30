import { apiHandler } from "@/lib/api-helpers";
import { loadQuoteForUser } from "@/lib/quote-route";
import { quotePdf } from "@/lib/quote-pdf";

export const runtime = "nodejs";

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return apiHandler(async () => {
    const { quote } = await loadQuoteForUser((await params).id, "quote.read");
    const pdf = await quotePdf(quote);
    const download = new URL(req.url).searchParams.has("download");
    return new Response(new Uint8Array(pdf), {
      headers: { "Content-Type": "application/pdf", "Content-Disposition": `${download ? "attachment" : "inline"}; filename="Devis-${quote.number}.pdf"`, "Cache-Control": "private, no-store" },
    });
  });
}
