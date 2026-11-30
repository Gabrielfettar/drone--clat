import Link from "next/link";
import { Users, PhoneCall, FileText, CheckCircle2, Euro, Target, AlertTriangle, ExternalLink } from "lucide-react";
import { prisma } from "@/lib/db";
import { auth } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { leadScope } from "@/lib/lead-access";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { KpiCard } from "@/components/dashboard/kpi-card";
import { LEAD_STATUS_META } from "@/lib/constants";
import { groupLeads, totals, pct, type ReportRow } from "@/lib/meta-report";
import { campaignSpend, metaAdAccountId } from "@/lib/meta-insights";
import { euros } from "@/lib/quote-math";
import type { Role } from "@prisma/client";

export const dynamic = "force-dynamic";

const PERIODS = [
  { key: "30", label: "30 jours", days: 30 },
  { key: "90", label: "90 jours", days: 90 },
  { key: "365", label: "12 mois", days: 365 },
  { key: "all", label: "Tout", days: null },
] as const;

const fmtDate = (d: Date) => d.toLocaleDateString("fr-FR", { day: "2-digit", month: "short", timeZone: "Europe/Paris" });

function Table({ rows, label, showSpend }: { rows: ReportRow[]; label: string; showSpend: boolean }) {
  if (!rows.length) return <p className="p-6 text-sm text-muted-foreground">Aucun prospect Meta sur cette période.</p>;
  const t = totals(rows);
  const line = (r: ReportRow, strong = false) => (
    <tr key={r.key} className={`border-b border-black/5 ${strong ? "font-semibold" : ""}`}>
      <td className="max-w-[280px] truncate p-3" title={r.key}>{r.key}</td>
      {showSpend && <td className="p-3 text-right">{r.spend ? euros(r.spend.spendCents) : "—"}</td>}
      <td className="p-3 text-right">{r.leads}</td>
      {showSpend && <td className="p-3 text-right">{r.costPerLeadCents != null ? euros(r.costPerLeadCents) : "—"}</td>}
      <td className="p-3 text-right">{r.contacted}<span className="ml-1 text-xs text-muted-foreground">{pct(r.contacted, r.leads) != null ? `${pct(r.contacted, r.leads)} %` : ""}</span></td>
      <td className="p-3 text-right">{r.quoted}</td>
      <td className="p-3 text-right">{r.won}<span className="ml-1 text-xs text-muted-foreground">{pct(r.won, r.leads) != null ? `${pct(r.won, r.leads)} %` : ""}</span></td>
      <td className="p-3 text-right">{euros(r.revenueCents)}</td>
      {showSpend && <td className="p-3 text-right">{r.roas != null ? `× ${r.roas.toLocaleString("fr-FR")}` : "—"}</td>}
    </tr>
  );
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="text-left text-xs text-muted-foreground">
          <tr className="border-b border-black/5">
            <th className="p-3 font-medium">{label}</th>
            {showSpend && <th className="p-3 text-right font-medium">Dépensé</th>}
            <th className="p-3 text-right font-medium">Prospects</th>
            {showSpend && <th className="p-3 text-right font-medium">Coût / prospect</th>}
            <th className="p-3 text-right font-medium">Contactés</th>
            <th className="p-3 text-right font-medium">Devis envoyés</th>
            <th className="p-3 text-right font-medium">Signés</th>
            <th className="p-3 text-right font-medium">Signé HT</th>
            {showSpend && <th className="p-3 text-right font-medium">Retour</th>}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => line(r))}
          {rows.length > 1 && line(t, true)}
        </tbody>
      </table>
    </div>
  );
}

export default async function MetaCampaignsPage({ searchParams }: { searchParams: Promise<{ p?: string }> }) {
  const session = await auth();
  const role = session?.user?.role as Role | undefined;
  if (!session?.user || !can(role, "analytics.read")) return <p className="text-sm text-muted-foreground">Accès refusé.</p>;
  const { p = "30" } = await searchParams;
  const period = PERIODS.find((x) => x.key === p) ?? PERIODS[0];
  const since = period.days ? new Date(Date.now() - period.days * 86_400_000) : undefined;
  const where = { source: "META_ADS" as const, ...(since ? { createdAt: { gte: since } } : {}) };
  const scope = leadScope(role, session.user.id) ?? { id: "__none__" };

  const [leads, recent, lastForm, spendInfo] = await Promise.all([
    prisma.lead.findMany({
      where,
      take: 5000,
      select: { adCampaign: true, adName: true, adPlatform: true, status: true, quotes: { select: { status: true, totalHtCents: true } } },
    }),
    prisma.lead.findMany({
      where: { ...where, ...scope },
      orderBy: { createdAt: "desc" },
      take: 25,
      select: { id: true, firstName: true, lastName: true, city: true, status: true, adCampaign: true, adName: true, adPlatform: true, tags: true, createdAt: true, owner: { select: { name: true } } },
    }),
    prisma.auditLog.findFirst({ where: { action: "automation.run", entityId: "meta.leads" }, orderBy: { createdAt: "desc" }, select: { createdAt: true } }),
    campaignSpend(period.days),
  ]);

  const showSpend = spendInfo.configured && !spendInfo.error;
  const byCampaign = groupLeads(leads, "campaign", showSpend ? spendInfo.spend : new Map());
  const byAd = groupLeads(leads.filter((l) => l.adName), "ad");
  const t = totals(byCampaign);
  const formsReady = Boolean(process.env.META_APP_SECRET && process.env.META_PAGE_ACCESS_TOKEN && process.env.META_VERIFY_TOKEN);
  const account = metaAdAccountId();
  const business = process.env.META_BUSINESS_ID;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight">Campagnes Meta</h1>
          <p className="mt-1 text-sm text-muted-foreground">Prospects venus des publicités Facebook et Instagram (formulaires instantanés et demandes sur le site), et ce qu’ils ont rapporté.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {account && (
            <a href={`https://adsmanager.facebook.com/adsmanager/manage/campaigns?act=${account}${business ? `&business_id=${business}` : ""}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-lg border border-black/10 px-3 py-1.5 text-xs hover:bg-black/[0.03]">
              Gestionnaire de publicités <ExternalLink className="h-3 w-3" />
            </a>
          )}
          {process.env.META_PIXEL_ID && (
            <a href={`https://business.facebook.com/events_manager2/list/dataset/${process.env.META_PIXEL_ID}/overview${business ? `?business_id=${business}` : ""}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-lg border border-black/10 px-3 py-1.5 text-xs hover:bg-black/[0.03]">
              Pixel <ExternalLink className="h-3 w-3" />
            </a>
          )}
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {PERIODS.map((x) => (
          <Link key={x.key} href={`/meta?p=${x.key}`} className={`rounded-full border px-3 py-1 text-xs ${x.key === period.key ? "border-foreground font-medium" : "border-black/10 text-muted-foreground hover:text-foreground"}`}>{x.label}</Link>
        ))}
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <KpiCard label="Prospects Meta" value={t.leads} icon={Users} />
        <KpiCard label="Contactés" value={t.leads ? `${pct(t.contacted, t.leads)} %` : "—"} hint={`${t.contacted} prospect(s)`} icon={PhoneCall} />
        <KpiCard label="Devis envoyés" value={t.quoted} icon={FileText} />
        <KpiCard label="Signés" value={t.won} hint={t.leads ? `${pct(t.won, t.leads)} % des prospects` : undefined} icon={CheckCircle2} />
        <KpiCard label="Signé HT" value={euros(t.revenueCents)} icon={Euro} />
      </div>
      {showSpend && t.spend && (
        <div className="grid gap-4 sm:grid-cols-3">
          <KpiCard label="Dépensé en publicité" value={euros(t.spend.spendCents)} icon={Target} />
          <KpiCard label="Coût par prospect" value={t.costPerLeadCents != null ? euros(t.costPerLeadCents) : "—"} icon={Target} />
          <KpiCard label="Retour (signé ÷ dépensé)" value={t.roas != null ? `× ${t.roas.toLocaleString("fr-FR")}` : "—"} icon={Euro} />
        </div>
      )}

      <Card>
        <CardContent className="space-y-2 p-4 text-sm">
          <p className="font-medium">Branchements</p>
          <ul className="space-y-1 text-muted-foreground">
            <li>{formsReady ? "✅" : "⏳"} Formulaires instantanés → CRM : {formsReady ? <>actif{lastForm ? `, dernier prospect reçu le ${lastForm.createdAt.toLocaleString("fr-FR", { timeZone: "Europe/Paris" })}` : ", aucun prospect reçu pour l’instant"}</> : "à finir (réglages META_APP_SECRET, META_VERIFY_TOKEN, META_PAGE_ACCESS_TOKEN)"}</li>
            <li>✅ Demandes du site après un clic sur une pub Meta : classées « Publicité Meta » automatiquement</li>
            <li>{showSpend ? "✅ Dépenses publicitaires : lues dans Meta (mises à jour toutes les 10 min)" : spendInfo.error ? <span className="inline-flex items-center gap-1 text-amber-700"><AlertTriangle className="h-3.5 w-3.5" /> {spendInfo.error}</span> : "⏳ Dépenses publicitaires : à brancher (réglages META_AD_ACCOUNT_ID et META_ADS_TOKEN) pour voir le coût par prospect"}</li>
          </ul>
          <p className="text-xs text-muted-foreground">Pour que les prospects du site soient rattachés à la bonne campagne, les liens des publicités doivent porter les paramètres utm_source=facebook, utm_campaign={"{{campaign.name}}"} et utm_content={"{{ad.name}}"}.</p>
        </CardContent>
      </Card>

      <section className="space-y-2">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">Par campagne</h2>
        <Card><CardContent className="p-0"><Table rows={byCampaign} label="Campagne" showSpend={showSpend} /></CardContent></Card>
      </section>

      {byAd.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">Par annonce</h2>
          <Card><CardContent className="p-0"><Table rows={byAd} label="Annonce" showSpend={false} /></CardContent></Card>
        </section>
      )}

      <section className="space-y-2">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">Derniers prospects Meta</h2>
        <Card>
          <CardContent className="p-0">
            {recent.length === 0 ? (
              <p className="p-6 text-sm text-muted-foreground">Aucun prospect Meta pour l’instant. Ils apparaîtront ici dès la première publicité.</p>
            ) : (
              <ul className="divide-y divide-black/5">
                {recent.map((l) => (
                  <li key={l.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 p-3 text-sm">
                    <span className="w-14 shrink-0 text-xs text-muted-foreground">{fmtDate(l.createdAt)}</span>
                    <Link href={`/leads/${l.id}`} className="font-medium hover:underline">{`${l.firstName} ${l.lastName}`.replace(/ —$/, "")}</Link>
                    {l.city && <span className="text-xs text-muted-foreground">{l.city}</span>}
                    <Badge variant="outline" className={LEAD_STATUS_META[l.status].color}>{LEAD_STATUS_META[l.status].label}</Badge>
                    <span className="ml-auto max-w-[360px] truncate text-xs text-muted-foreground" title={[l.adCampaign, l.adName].filter(Boolean).join(" · ")}>
                      {l.tags.includes("formulaire-meta") ? "Formulaire" : "Site"}{l.adPlatform && l.adPlatform !== "Site web" ? ` ${l.adPlatform}` : ""}{l.adCampaign ? ` · ${l.adCampaign}` : ""}{l.owner?.name ? ` · ${l.owner.name}` : ""}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </section>
    </div>
  );
}
