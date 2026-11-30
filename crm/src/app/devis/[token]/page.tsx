import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { companyIdentity } from "@/lib/quotes";
import { euros, isExpired } from "@/lib/quote-math";
import { PublicQuoteResponse } from "@/components/quotes/public-quote-response";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Votre devis", robots: { index: false, follow: false } };

const dateFr = (d: Date) => d.toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Paris" });

/** Page publique du devis (lien secret envoyé au client) : consulter, télécharger, accepter ou refuser. */
export default async function PublicQuotePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(token)) notFound();
  const quote = await prisma.quote.findUnique({ where: { publicToken: token }, include: { lines: { orderBy: { position: "asc" } } } });
  if (!quote || quote.status === "DRAFT") notFound();

  // Première consultation : notée sur la fiche (utile pour la relance)
  if (!quote.viewedAt) {
    await prisma.quote.update({ where: { id: quote.id }, data: { viewedAt: new Date() } });
    if (quote.leadId) await prisma.activity.create({ data: { type: "SYSTEM", title: `Devis ${quote.number} consulté par le client`, leadId: quote.leadId, dealId: quote.dealId } }).catch(() => {});
  }
  const company = companyIdentity();
  const expired = quote.status === "SENT" && isExpired(quote.validUntil);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900" style={{ colorScheme: "light" }}>
      <div className="mx-auto max-w-2xl px-4 py-8 sm:py-12">
        <div className="flex items-center gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/logo-drone-eclat.png" alt="" width={44} height={44} className="h-11 w-11" />
          <p className="text-sm font-bold uppercase tracking-wider text-[#0a1f37]">{company.tradeName}</p>
        </div>
        <h1 className="mt-4 text-2xl font-bold sm:text-3xl">Devis {quote.number}</h1>
        <p className="mt-1 text-slate-600">{quote.title}</p>

        <div className="mt-6 rounded-xl border border-slate-200 bg-white">
          <ul className="divide-y divide-slate-100">
            {quote.lines.map((l) => (
              <li key={l.id} className="flex justify-between gap-4 p-4 text-sm">
                <div>
                  <p className="font-medium">{l.label}</p>
                  <p className="text-slate-500">{l.quantity.toLocaleString("fr-FR")} {l.unit} × {euros(l.unitPriceCents)} HT{l.discountPct > 0 ? ` · remise ${l.discountPct} %` : ""}</p>
                  {l.description && <p className="mt-1 text-slate-500">{l.description}</p>}
                </div>
                <p className="whitespace-nowrap font-semibold">{euros(l.totalHtCents)}</p>
              </li>
            ))}
          </ul>
          <dl className="space-y-1 border-t border-slate-200 p-4 text-sm">
            {quote.discountPct > 0 && <div className="flex justify-between text-slate-600"><dt>Remise {quote.discountPct} %</dt><dd>appliquée</dd></div>}
            <div className="flex justify-between"><dt>Total HT</dt><dd className="font-medium">{euros(quote.totalHtCents)}</dd></div>
            <div className="flex justify-between text-slate-600"><dt>{quote.vatRate === 0 ? "TVA non applicable, art. 293 B du CGI" : `TVA ${String(quote.vatRate).replace(".", ",")} %`}</dt><dd>{euros(quote.totalVatCents)}</dd></div>
            <div className="flex justify-between pt-1 text-lg font-bold"><dt>Total TTC</dt><dd>{euros(quote.totalTtcCents)}</dd></div>
          </dl>
        </div>

        <p className="mt-3 text-sm text-slate-600">Valable jusqu'au {dateFr(quote.validUntil)}. <a className="font-medium text-[#0071c2] underline" href={`/api/public/quotes/${token}/pdf`} target="_blank" rel="noreferrer">Voir le devis complet (PDF)</a> : conditions et mentions légales.</p>

        <div className="mt-8">
          {quote.status === "SENT" && !expired && <PublicQuoteResponse token={token} clientName={quote.clientName} />}
          {quote.status === "SENT" && expired && <Notice>La date de validité de ce devis est dépassée. Contactez-nous pour le mettre à jour : {company.email}{company.phone ? ` · ${company.phone}` : ""}.</Notice>}
          {quote.status === "ACCEPTED" && <Notice tone="ok">Devis accepté{quote.acceptedName ? ` par ${quote.acceptedName}` : ""}{quote.acceptedAt ? ` le ${dateFr(quote.acceptedAt)}` : ""}. Merci de votre confiance.</Notice>}
          {quote.status === "DECLINED" && <Notice>Vous avez décliné ce devis. Votre projet évolue ? Écrivez-nous : {company.email}.</Notice>}
          {quote.status === "CANCELED" && <Notice>Ce devis a été remplacé ou annulé. Utilisez le lien du devis le plus récent, ou contactez-nous : {company.email}.</Notice>}
        </div>

        <p className="mt-10 text-xs text-slate-500">
          {company.name ? `${company.name} · ` : ""}{company.siret ? `SIRET ${company.siret} · ` : ""}{company.email}{company.phone ? ` · ${company.phone}` : ""}
        </p>
      </div>
    </div>
  );
}

function Notice({ children, tone }: { children: React.ReactNode; tone?: "ok" }) {
  return <div className={`rounded-xl border p-5 text-sm ${tone === "ok" ? "border-emerald-200 bg-emerald-50 text-emerald-900" : "border-slate-200 bg-white text-slate-700"}`}>{children}</div>;
}
