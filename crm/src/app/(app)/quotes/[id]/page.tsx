import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { prisma } from "@/lib/db";
import { auth } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { Badge } from "@/components/ui/badge";
import { QuoteEditor } from "@/components/quotes/quote-editor";
import { companyIdentity, publicQuoteUrl, QUOTE_STATUS_LABEL, quoteScope, sendBlockers } from "@/lib/quotes";
import type { Role } from "@prisma/client";

export const dynamic = "force-dynamic";

export default async function QuotePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await auth();
  const role = session?.user?.role as Role | undefined;
  if (!session?.user || !can(role, "quote.read")) return <p className="text-sm text-muted-foreground">Accès refusé.</p>;

  const quote = await prisma.quote.findFirst({
    where: { id, ...quoteScope(role, session.user.id) },
    include: { lines: { orderBy: { position: "asc" } }, lead: { select: { id: true, firstName: true, lastName: true, companyName: true } }, intervention: { select: { id: true } } },
  });
  if (!quote) notFound();
  const blockers = ["DRAFT", "SENT"].includes(quote.status) ? await sendBlockers(quote.id) : [];
  const company = companyIdentity();

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Link href={quote.lead ? `/leads/${quote.lead.id}` : "/quotes"} className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
            <ArrowLeft className="h-3 w-3" /> {quote.lead ? `${quote.lead.companyName || `${quote.lead.firstName} ${quote.lead.lastName}`}` : "Tous les devis"}
          </Link>
          <h1 className="mt-1 font-display text-2xl font-semibold tracking-tight">Devis {quote.number}</h1>
          <p className="text-sm text-muted-foreground">{quote.title}</p>
        </div>
        <Badge variant="outline">{QUOTE_STATUS_LABEL[quote.status]}</Badge>
      </div>
      <QuoteEditor
        canWrite={can(role, "quote.write")}
        blockers={blockers}
        vatFranchise={company.vatFranchise}
        quote={{
          id: quote.id, number: quote.number, status: quote.status, title: quote.title,
          clientName: quote.clientName, clientCompany: quote.clientCompany, clientEmail: quote.clientEmail, clientPhone: quote.clientPhone, clientAddress: quote.clientAddress,
          siteAddress: quote.siteAddress, sitePostalCode: quote.sitePostalCode, siteCity: quote.siteCity,
          vatRate: quote.vatRate, discountPct: quote.discountPct, validUntil: quote.validUntil.toISOString(), conditions: quote.conditions, internalNote: quote.internalNote,
          publicUrl: publicQuoteUrl(quote.publicToken), sentAt: quote.sentAt?.toISOString() ?? null, acceptedAt: quote.acceptedAt?.toISOString() ?? null,
          acceptedName: quote.acceptedName, declineReason: quote.declineReason,
          lead: quote.lead ? { id: quote.lead.id, name: `${quote.lead.firstName} ${quote.lead.lastName}` } : null,
          interventionId: quote.intervention?.id ?? null,
          lines: quote.lines.map((l) => ({ label: l.label, description: l.description, quantity: l.quantity, unit: l.unit, unitPriceCents: l.unitPriceCents, discountPct: l.discountPct })),
        }}
      />
    </div>
  );
}
