import Link from "next/link";
import { FileText, Send, CheckCircle2, Percent } from "lucide-react";
import { prisma } from "@/lib/db";
import { auth } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { KpiCard } from "@/components/dashboard/kpi-card";
import { QUOTE_STATUS_LABEL, quoteScope } from "@/lib/quotes";
import { euros, isExpired } from "@/lib/quote-math";
import type { QuoteStatus, Role } from "@prisma/client";

export const dynamic = "force-dynamic";

const FILTERS: { key: string; label: string; status?: QuoteStatus[] }[] = [
  { key: "open", label: "En cours", status: ["DRAFT", "SENT"] },
  { key: "DRAFT", label: "Brouillons", status: ["DRAFT"] },
  { key: "SENT", label: "Envoyés", status: ["SENT"] },
  { key: "ACCEPTED", label: "Acceptés", status: ["ACCEPTED"] },
  { key: "DECLINED", label: "Refusés", status: ["DECLINED"] },
  { key: "all", label: "Tous" },
];
const TONE: Record<QuoteStatus, string> = {
  DRAFT: "text-muted-foreground", SENT: "text-sky-500 border-sky-500/40", ACCEPTED: "text-emerald-500 border-emerald-500/40", DECLINED: "text-red-500 border-red-500/40", CANCELED: "text-muted-foreground line-through",
};

export default async function QuotesPage({ searchParams }: { searchParams: Promise<{ f?: string; q?: string }> }) {
  const session = await auth();
  const role = session?.user?.role as Role | undefined;
  if (!session?.user || !can(role, "quote.read")) return <p className="text-sm text-muted-foreground">Accès refusé.</p>;
  const { f = "open", q = "" } = await searchParams;
  const filter = FILTERS.find((x) => x.key === f) ?? FILTERS[0];
  const scope = quoteScope(role, session.user.id);
  const search = q.trim();

  const [quotes, stats] = await Promise.all([
    prisma.quote.findMany({
      where: {
        ...scope,
        ...(filter.status ? { status: { in: filter.status } } : {}),
        ...(search ? { OR: [{ number: { contains: search, mode: "insensitive" } }, { clientName: { contains: search, mode: "insensitive" } }, { clientCompany: { contains: search, mode: "insensitive" } }, { title: { contains: search, mode: "insensitive" } }, { siteCity: { contains: search, mode: "insensitive" } }] } : {}),
      },
      orderBy: { updatedAt: "desc" },
      take: 200,
      select: { id: true, number: true, title: true, status: true, clientName: true, clientCompany: true, siteCity: true, totalHtCents: true, totalTtcCents: true, validUntil: true, sentAt: true, createdAt: true },
    }),
    prisma.quote.groupBy({ by: ["status"], where: { ...scope, createdAt: { gte: new Date(Date.now() - 365 * 86_400_000) } }, _count: true, _sum: { totalHtCents: true } }),
  ]);
  const s = (st: QuoteStatus) => stats.find((x) => x.status === st);
  const answered = (s("ACCEPTED")?._count ?? 0) + (s("DECLINED")?._count ?? 0);
  const rate = answered ? Math.round(((s("ACCEPTED")?._count ?? 0) / answered) * 100) : null;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-semibold tracking-tight">Devis</h1>
        <p className="mt-1 text-sm text-muted-foreground">Un devis se crée depuis la fiche du prospect. Envoyé par e-mail, il peut être accepté en ligne : le chantier est alors créé tout seul.</p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard label="Brouillons" value={s("DRAFT")?._count ?? 0} icon={FileText} />
        <KpiCard label="Envoyés en attente" value={euros(s("SENT")?._sum.totalHtCents ?? 0)} icon={Send} />
        <KpiCard label="Signés (12 mois, HT)" value={euros(s("ACCEPTED")?._sum.totalHtCents ?? 0)} icon={CheckCircle2} />
        <KpiCard label="Taux d'acceptation" value={rate === null ? "—" : `${rate} %`} icon={Percent} />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {FILTERS.map((x) => (
          <Link key={x.key} href={`/quotes?f=${x.key}${search ? `&q=${encodeURIComponent(search)}` : ""}`} className={`rounded-full border px-3 py-1 text-xs ${x.key === filter.key ? "border-foreground font-medium" : "border-black/10 text-muted-foreground hover:text-foreground"}`}>{x.label}</Link>
        ))}
        <form className="ml-auto" action="/quotes">
          <input type="hidden" name="f" value={filter.key} />
          <input name="q" defaultValue={search} placeholder="N°, client, commune…" className="h-8 w-56 rounded-lg border border-black/10 bg-secondary/40 px-3 text-sm" />
        </form>
      </div>
      <Card>
        <CardContent className="p-0">
          {quotes.length === 0 ? (
            <p className="p-6 text-sm text-muted-foreground">Aucun devis ici. Ouvrez une fiche prospect et cliquez sur « Créer un devis ».</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-left text-xs text-muted-foreground"><tr className="border-b border-black/5">
                  <th className="p-3 font-medium">N°</th><th className="p-3 font-medium">Client</th><th className="p-3 font-medium">Objet</th><th className="p-3 text-right font-medium">Total HT</th><th className="p-3 font-medium">Validité</th><th className="p-3 font-medium">Statut</th>
                </tr></thead>
                <tbody>
                  {quotes.map((qq) => {
                    const expired = qq.status === "SENT" && isExpired(qq.validUntil);
                    return (
                      <tr key={qq.id} className="border-b border-black/5 hover:bg-black/[0.02]">
                        <td className="p-3 font-mono text-xs"><Link href={`/quotes/${qq.id}`} className="hover:underline">{qq.number}</Link></td>
                        <td className="p-3"><Link href={`/quotes/${qq.id}`} className="hover:underline">{qq.clientCompany || qq.clientName}</Link>{qq.siteCity && <span className="block text-xs text-muted-foreground">{qq.siteCity}</span>}</td>
                        <td className="max-w-[320px] truncate p-3 text-muted-foreground">{qq.title}</td>
                        <td className="p-3 text-right font-medium">{euros(qq.totalHtCents)}</td>
                        <td className={`p-3 text-xs ${expired ? "text-red-500" : "text-muted-foreground"}`}>{qq.validUntil.toLocaleDateString("fr-FR")}{expired ? " · expiré" : ""}</td>
                        <td className="p-3"><Badge variant="outline" className={TONE[qq.status]}>{QUOTE_STATUS_LABEL[qq.status]}</Badge></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
