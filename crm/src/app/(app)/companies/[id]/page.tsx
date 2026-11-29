import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ArrowLeft,
  Building2,
  Globe,
  MapPin,
  Linkedin,
  Users,
  Briefcase,
  Phone,
  Mail,
  Activity as ActivityIcon,
  Sparkles,
  Clock,
  ExternalLink,
} from "lucide-react";
import { prisma } from "@/lib/db";
import { auth } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { LeadStatusBadge } from "@/components/leads/lead-status-badge";
import { ProspectNavigator } from "@/components/leads/prospect-navigator";
import { DEAL_STAGE_META, LEAD_STATUS_META, LEAD_STATUSES } from "@/lib/constants";
import { formatCurrency, fromNow, initialsOf, scoreBgColor, pappersUrl } from "@/lib/utils";

export default async function CompanyDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await auth();

  let company: any = null;
  let extraLeads: any[] = [];
  try {
    company = await prisma.company.findUnique({
      where: { id },
      include: {
        leads: {
          orderBy: { updatedAt: "desc" },
          include: {
            owner: { select: { name: true, image: true } },
            deals: { select: { id: true, value: true, stage: true } },
            calls: { select: { id: true, createdAt: true, outcome: true }, orderBy: { createdAt: "desc" }, take: 1 },
            activities: {
              select: { id: true, type: true, title: true, createdAt: true },
              orderBy: { createdAt: "desc" },
              take: 1,
            },
            _count: { select: { calls: true, activities: true, deals: true } },
          },
        },
        deals: {
          orderBy: { updatedAt: "desc" },
          include: {
            owner: { select: { name: true, image: true } },
            lead: { select: { id: true, firstName: true, lastName: true } },
          },
        },
        owner: { select: { name: true, email: true, image: true } },
      },
    });

    if (company) {
      // Also pick up leads matched by hospital name (legacy / not yet linked)
      extraLeads = await prisma.lead.findMany({
        where: {
          companyId: null,
          hospital: { equals: company.name, mode: "insensitive" },
        },
        orderBy: { updatedAt: "desc" },
        include: {
          owner: { select: { name: true, image: true } },
          deals: { select: { id: true, value: true, stage: true } },
          calls: { select: { id: true, createdAt: true, outcome: true }, orderBy: { createdAt: "desc" }, take: 1 },
          activities: {
            select: { id: true, type: true, title: true, createdAt: true },
            orderBy: { createdAt: "desc" },
            take: 1,
          },
          _count: { select: { calls: true, activities: true, deals: true } },
        },
      });
    }
  } catch {
    /* db not ready */
  }

  if (!company) notFound();

  const pappersLink = pappersUrl(company.name, company.siren);

  // Merge & dedupe leads
  const leadMap = new Map<string, any>();
  for (const l of [...company.leads, ...extraLeads]) leadMap.set(l.id, l);
  const leads = Array.from(leadMap.values());

  // Merge & dedupe deals
  const dealMap = new Map<string, any>();
  for (const d of company.deals) dealMap.set(d.id, d);
  for (const l of extraLeads) for (const d of (l.deals || [])) dealMap.set(d.id, d);
  // Also pull deals linked to leads from company.leads
  for (const l of company.leads) for (const d of (l.deals || [])) if (!dealMap.has(d.id)) dealMap.set(d.id, d);
  const deals = Array.from(dealMap.values());

  // KPIs
  const totalDealsValue = deals.reduce((s: number, d: any) => s + (d.value || 0), 0);
  const wonValue = deals.filter((d: any) => d.stage === "WON").reduce((s: number, d: any) => s + (d.value || 0), 0);
  const openDeals = deals.filter((d: any) => d.stage !== "WON" && d.stage !== "LOST");

  // Status breakdown
  const statusCounts: Record<string, number> = {};
  for (const l of leads) statusCounts[l.status] = (statusCounts[l.status] || 0) + 1;
  const wonLeads = statusCounts["WON"] || 0;
  const activeLeads = leads.length - (statusCounts["LOST"] || 0) - (statusCounts["INACTIVE"] || 0);

  // Aggregate latest activities (cap at 12)
  const allActivities = leads
    .flatMap((l: any) =>
      (l.activities || []).map((a: any) => ({
        ...a,
        leadId: l.id,
        leadName: `${l.firstName} ${l.lastName}`,
      }))
    )
    .sort((a: any, b: any) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .slice(0, 12);

  return (
    <div className="space-y-6">
      <Link href="/companies" className="inline-flex items-center gap-2 text-xs text-muted-foreground hover:text-foreground">
        <ArrowLeft className="h-3.5 w-3.5" /> Retour aux établissements
      </Link>

      {/* Header */}
      <div className="rounded-2xl border border-black/5 bg-gradient-to-br from-muted/60 via-muted/40 to-transparent p-6">
        <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
          <Avatar className="h-16 w-16 ring-2 ring-gold-500/30 shrink-0">
            <AvatarFallback className="bg-gold-500/15 text-gold-600 text-lg font-semibold">
              {initialsOf(company.name)}
            </AvatarFallback>
          </Avatar>
          <div className="flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-display text-2xl font-semibold tracking-tight">{company.name}</h1>
              <span className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium ${scoreBgColor(company.acquisitionPotential)}`}>
                Potentiel {company.acquisitionPotential}
              </span>
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
              {(company.nafSector || company.sector) && <span className="inline-flex items-center gap-1.5"><Building2 className="h-3.5 w-3.5" />{company.nafSector ?? company.sector}{company.naf ? ` · ${company.naf}` : ""}</span>}
              {company.siren && <span className="font-mono text-xs text-gold-600">SIREN {company.siren}</span>}
              {(company.city || company.region) && (
                <span className="inline-flex items-center gap-1.5"><MapPin className="h-3.5 w-3.5" />{[company.city, company.region].filter(Boolean).join(" · ")}</span>
              )}
              {company.website && (
                <a href={company.website} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 hover:text-gold-600">
                  <Globe className="h-3.5 w-3.5" />{company.website.replace(/^https?:\/\//, "")}
                </a>
              )}
              {company.linkedinUrl && (
                <a href={company.linkedinUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 hover:text-gold-600">
                  <Linkedin className="h-3.5 w-3.5" />LinkedIn
                </a>
              )}
              {pappersLink && (
                <a href={pappersLink} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 hover:text-gold-600">
                  <ExternalLink className="h-3.5 w-3.5" />Pappers
                </a>
              )}
            </div>
            {company.description && (
              <p className="mt-4 max-w-2xl text-sm text-foreground/80">{company.description}</p>
            )}
          </div>
          <div className="flex flex-wrap items-start gap-2">
            <ProspectNavigator type="company" currentId={company.id} />
          </div>
        </div>
      </div>

      {/* KPIs */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card><CardContent className="p-4">
          <p className="text-xs uppercase tracking-wider text-muted-foreground">Contacts liés</p>
          <p className="mt-1 font-display text-2xl font-semibold">{leads.length}</p>
          <p className="text-[11px] text-muted-foreground mt-1">{activeLeads} actifs · {wonLeads} clients</p>
        </CardContent></Card>
        <Card><CardContent className="p-4">
          <p className="text-xs uppercase tracking-wider text-muted-foreground">Deals ouverts</p>
          <p className="mt-1 font-display text-2xl font-semibold">{openDeals.length}</p>
          <p className="text-[11px] text-muted-foreground mt-1">{deals.length} total</p>
        </CardContent></Card>
        <Card><CardContent className="p-4">
          <p className="text-xs uppercase tracking-wider text-muted-foreground">Pipeline associé</p>
          <p className="mt-1 font-display text-2xl font-semibold text-gold-600">{formatCurrency(totalDealsValue)}</p>
          <p className="text-[11px] text-muted-foreground mt-1">Won {formatCurrency(wonValue)}</p>
        </CardContent></Card>
        <Card><CardContent className="p-4">
          <p className="text-xs uppercase tracking-wider text-muted-foreground">Statuts leads</p>
          <div className="mt-2 flex flex-wrap gap-1">
            {LEAD_STATUSES.filter((s) => statusCounts[s]).slice(0, 6).map((s) => {
              const meta = LEAD_STATUS_META[s];
              return (
                <span key={s} className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-medium ${meta.color}`}>
                  <span className={`h-1.5 w-1.5 rounded-full ${meta.dot}`} />
                  {statusCounts[s]} {meta.label}
                </span>
              );
            })}
            {leads.length === 0 && <span className="text-[11px] text-muted-foreground">—</span>}
          </div>
        </CardContent></Card>
      </div>

      {/* Detailed leads table */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle className="text-sm flex items-center gap-2"><Users className="h-4 w-4" /> Contacts & avancée ({leads.length})</CardTitle>
        </CardHeader>
        <CardContent>
          {leads.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">Aucun lead associé à cet établissement.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full text-sm">
                <thead>
                  <tr className="text-[10px] uppercase tracking-wider text-muted-foreground border-b border-black/5">
                    <th className="text-left py-2 px-3">Contact</th>
                    <th className="text-left py-2 px-3">Fonction</th>
                    <th className="text-left py-2 px-3">Statut</th>
                    <th className="text-left py-2 px-3">Score</th>
                    <th className="text-left py-2 px-3">Contact</th>
                    <th className="text-left py-2 px-3">Dernière activité</th>
                    <th className="text-left py-2 px-3">Deals</th>
                    <th className="text-left py-2 px-3">Owner</th>
                  </tr>
                </thead>
                <tbody>
                  {leads.map((l: any) => {
                    const lastActivity = l.activities?.[0];
                    const lastCall = l.calls?.[0];
                    const lastInteraction =
                      lastActivity && lastCall
                        ? new Date(lastActivity.createdAt) > new Date(lastCall.createdAt)
                          ? { type: "activity", at: lastActivity.createdAt, label: lastActivity.title }
                          : { type: "call", at: lastCall.createdAt, label: `Appel · ${lastCall.outcome}` }
                        : lastActivity
                        ? { type: "activity", at: lastActivity.createdAt, label: lastActivity.title }
                        : lastCall
                        ? { type: "call", at: lastCall.createdAt, label: `Appel · ${lastCall.outcome}` }
                        : null;
                    const dealsValue = (l.deals || []).reduce((s: number, d: any) => s + (d.value || 0), 0);
                    return (
                      <tr key={l.id} className="border-b border-black/5 hover:bg-black/[0.02] transition-colors">
                        <td className="py-2 px-3">
                          <Link href={`/leads/${l.id}`} className="flex items-center gap-2 hover:text-gold-600">
                            <Avatar className="h-7 w-7"><AvatarFallback className="text-[10px] bg-secondary">{initialsOf(`${l.firstName} ${l.lastName}`)}</AvatarFallback></Avatar>
                            <div className="min-w-0">
                              <p className="font-medium truncate">{l.title ? `${l.title} ` : ""}{l.firstName} {l.lastName}</p>
                              <div className="flex items-center gap-2 text-[10px] text-muted-foreground">
                                {l.email && <span className="inline-flex items-center gap-0.5"><Mail className="h-3 w-3" />✓</span>}
                                {l.phone && <span className="inline-flex items-center gap-0.5"><Phone className="h-3 w-3" />✓</span>}
                                {l.linkedinUrl && <span className="inline-flex items-center gap-0.5"><Linkedin className="h-3 w-3" />✓</span>}
                              </div>
                            </div>
                          </Link>
                        </td>
                        <td className="py-2 px-3 text-xs text-muted-foreground">{l.specialty ?? "—"}</td>
                        <td className="py-2 px-3"><LeadStatusBadge status={l.status} /></td>
                        <td className="py-2 px-3">
                          <span className={`inline-flex rounded-md px-1.5 py-0.5 text-[10px] font-medium ${scoreBgColor(l.score)}`}>
                            {l.score}
                          </span>
                        </td>
                        <td className="py-2 px-3 text-[11px] text-muted-foreground">
                          {l.lastContactAt ? fromNow(l.lastContactAt) : "Jamais"}
                          {l._count.calls > 0 && <span className="block text-[10px]">{l._count.calls} appel{l._count.calls > 1 ? "s" : ""}</span>}
                        </td>
                        <td className="py-2 px-3 text-[11px]">
                          {lastInteraction ? (
                            <div>
                              <p className="truncate max-w-[200px]" title={lastInteraction.label}>{lastInteraction.label}</p>
                              <p className="text-muted-foreground">{fromNow(lastInteraction.at)}</p>
                            </div>
                          ) : (
                            <span className="text-muted-foreground">—</span>
                          )}
                        </td>
                        <td className="py-2 px-3 text-[11px]">
                          {l._count.deals > 0 ? (
                            <div>
                              <p className="font-medium text-gold-600">{l._count.deals} deal{l._count.deals > 1 ? "s" : ""}</p>
                              <p className="text-muted-foreground">{formatCurrency(dealsValue)}</p>
                            </div>
                          ) : (
                            <span className="text-muted-foreground">—</span>
                          )}
                        </td>
                        <td className="py-2 px-3">
                          {l.owner ? (
                            <div className="flex items-center gap-1.5">
                              <Avatar className="h-5 w-5">
                                {l.owner.image && <AvatarImage src={l.owner.image} />}
                                <AvatarFallback className="text-[8px] bg-secondary">{initialsOf(l.owner.name)}</AvatarFallback>
                              </Avatar>
                              <span className="text-[10px] text-muted-foreground truncate max-w-[80px]">{l.owner.name}</span>
                            </div>
                          ) : (
                            <span className="text-[10px] text-muted-foreground">—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Deals + activity timeline */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle className="text-sm flex items-center gap-2"><Briefcase className="h-4 w-4" /> Deals ({deals.length})</CardTitle></CardHeader>
          <CardContent className="space-y-2">
            {deals.length === 0 && <p className="text-sm text-muted-foreground">Aucun deal en cours.</p>}
            {deals.map((d: any) => {
              const stage = DEAL_STAGE_META[d.stage as keyof typeof DEAL_STAGE_META];
              return (
                <div key={d.id} className="flex items-center gap-3 rounded-lg border border-black/5 bg-black/[0.02] p-3">
                  <Briefcase className="h-4 w-4 text-gold-600" />
                  <div className="flex-1 min-w-0">
                    <p className="truncate text-sm font-medium">{d.title}</p>
                    <p className="text-[11px] text-muted-foreground">
                      {d.lead && (<>Lead: {d.lead.firstName} {d.lead.lastName} · </>)}
                      Close {d.expectedCloseAt ? fromNow(d.expectedCloseAt) : "—"}
                    </p>
                  </div>
                  <span className="text-sm font-semibold text-gold-600">{formatCurrency(d.value)}</span>
                  <Badge className={`text-[10px] ${stage?.accent}`}>{stage?.label}</Badge>
                </div>
              );
            })}
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle className="text-sm flex items-center gap-2"><ActivityIcon className="h-4 w-4" /> Timeline activité</CardTitle></CardHeader>
          <CardContent>
            {allActivities.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">Pas d'activité récente.</p>
            ) : (
              <div className="space-y-3">
                {allActivities.map((a: any) => (
                  <div key={a.id} className="flex items-start gap-3 text-xs">
                    <div className="mt-0.5 rounded-md bg-black/[0.03] p-1.5 ring-1 ring-black/5">
                      {a.type === "CALL" ? <Phone className="h-3 w-3 text-gold-600" /> :
                        a.type === "EMAIL" ? <Mail className="h-3 w-3 text-sky-700" /> :
                        a.type === "STATUS_CHANGE" ? <Sparkles className="h-3 w-3 text-violet-700" /> :
                        <Clock className="h-3 w-3 text-muted-foreground" />}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="font-medium truncate">{a.title}</p>
                      <p className="text-[10px] text-muted-foreground">
                        <Link href={`/leads/${a.leadId}`} className="hover:text-gold-600">{a.leadName}</Link>
                        {" · "}{fromNow(a.createdAt)}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
