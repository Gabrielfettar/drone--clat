import Link from "next/link";
import { Plus, Building2, MapPin, Upload, Users, TrendingUp, ChevronRight, User, ExternalLink } from "lucide-react";
import { prisma } from "@/lib/db";
import { auth } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { CompanySearchFilters } from "@/components/leads/company-search-filters";
import { PappersLink } from "@/components/pappers-link";
import { LeadsPagination } from "@/components/leads/leads-pagination";
import { LinkedInExport } from "@/components/leads/linkedin-export";
import { SendToDialerButton } from "@/components/leads/send-to-dialer-button";
import { CallSessionButton } from "@/components/voice/call-button";
import { voiceReady } from "@/lib/voice";
import { CLIENT_TYPE_META } from "@/lib/constants";
import { LeadStatusBadge } from "@/components/leads/lead-status-badge";
import { LEAD_STATUS_META, LEAD_STATUSES } from "@/lib/constants";
import { formatCurrency, initialsOf, fromNow, pappersUrl } from "@/lib/utils";
import { backfillCompaniesFromHospitals } from "@/lib/company-sync";
import { NAF_SECTORS } from "@/lib/naf-sectors";
import type { Prisma, Role } from "@prisma/client";

type SearchParams = { q?: string; status?: string; sector?: string; nafSector?: string; region?: string; civility?: string; page?: string };

const FEMALE_TITLES = ["Mme", "Mme.", "Madame", "Mlle", "Mlle.", "Mademoiselle"];
const MALE_TITLES = ["M", "M.", "Mr", "Mr.", "Monsieur"];

function titleMatches(titles: string[]): Prisma.LeadWhereInput[] {
  return titles.map((title) => ({ title: { equals: title, mode: "insensitive" } }));
}

function civilityWhere(civility?: string): Prisma.LeadWhereInput | null {
  if (civility === "female") return { OR: titleMatches(FEMALE_TITLES) };
  if (civility === "male") return { OR: titleMatches(MALE_TITLES) };
  if (civility === "unknown") {
    return {
      OR: [
        { title: null },
        { title: "" },
        { NOT: { OR: titleMatches([...FEMALE_TITLES, ...MALE_TITLES]) } },
      ],
    };
  }
  return null;
}

export default async function LeadsPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const session = await auth();
  const role = session?.user?.role as Role | undefined;
  const params = await searchParams;
  const page = Number(params.page ?? "1");
  const pageSize = 24;

  const detailSearch = (() => {
    const sp = new URLSearchParams();
    ["q", "status", "region", "sector", "nafSector", "civility", "page"].forEach((k) => {
      if (params[k as keyof SearchParams]) sp.set(k, params[k as keyof SearchParams] as string);
    });
    return sp.toString();
  })();

  // Auto-backfill: if any lead with a hospital field is still not linked to a Company, fix it.
  // Only runs the heavy sync when actually needed (unlinked leads exist).
  try {
    const unlinkedCount = await prisma.lead.count({
      where: { hospital: { not: null }, NOT: { hospital: "" }, companyId: null },
    });
    if (unlinkedCount > 0) {
      await backfillCompaniesFromHospitals({ ownerId: session?.user?.id ?? null });
    }
  } catch {
    /* non-blocking — never fail the page render */
  }

  // Build company filter
  const where: any = {};
  const andClauses: any[] = [];

  if (params.q) {
    const q = params.q;
    andClauses.push({
      OR: [
        { name: { contains: q, mode: "insensitive" } },
        { sector: { contains: q, mode: "insensitive" } },
        { city: { contains: q, mode: "insensitive" } },
        { region: { contains: q, mode: "insensitive" } },
        { description: { contains: q, mode: "insensitive" } },
        { siren: { contains: q, mode: "insensitive" } },
        // Search matches any linked lead name / specialty / phone
        { leads: { some: { OR: [
          { firstName: { contains: q, mode: "insensitive" } },
          { lastName: { contains: q, mode: "insensitive" } },
          { specialty: { contains: q, mode: "insensitive" } },
          { phone: { contains: q, mode: "insensitive" } },
        ]}}},
      ],
    });
  }
  if (params.status && params.status !== "all") {
    andClauses.push({ leads: { some: { status: params.status as any } } });
  }
  if (params.sector && params.sector !== "all") {
    andClauses.push({ sector: { contains: params.sector, mode: "insensitive" } });
  }
  if (params.nafSector && params.nafSector !== "all") {
    const divisions = Object.entries(NAF_SECTORS)
      .filter(([, label]) => label === params.nafSector)
      .map(([code]) => code);
    const prefixFilters = divisions.map((code) => ({ naf: { startsWith: code } }));
    const sectorPrefixFilters = divisions.map((code) => ({ sector: { startsWith: code } }));
    andClauses.push({
      OR: [
        { nafSector: params.nafSector },
        ...(prefixFilters.length ? prefixFilters : []),
        ...(sectorPrefixFilters.length ? sectorPrefixFilters : []),
      ],
    });
  }
  if (params.region && params.region !== "all") {
    andClauses.push({ region: params.region });
  }
  const contactCivilityWhere = civilityWhere(params.civility);
  if (contactCivilityWhere) {
    andClauses.push({ leads: { some: contactCivilityWhere } });
  }
  if (role === "SALES" && session?.user?.id) {
    andClauses.push({ ownerId: session.user.id });
  }
  if (andClauses.length > 0) where.AND = andClauses;

  let companies: any[] = [];
  let total = 0;
  try {
    [companies, total] = await Promise.all([
      prisma.company.findMany({
        where,
        orderBy: [{ updatedAt: "desc" }],
        take: pageSize,
        skip: (page - 1) * pageSize,
        include: {
          _count: {
            select: {
              leads: contactCivilityWhere ? { where: contactCivilityWhere } : true,
              deals: true,
            },
          },
          deals: { select: { value: true, stage: true } },
          leads: {
            ...(contactCivilityWhere ? { where: contactCivilityWhere } : {}),
            orderBy: { updatedAt: "desc" },
            take: 5,
            select: {
              id: true,
              firstName: true,
              lastName: true,
              specialty: true,
              status: true,
              lastContactAt: true,
            },
          },
        },
      }),
      prisma.company.count({ where }),
    ]);
  } catch {
    /* DB might not be ready */
  }

  // Leads with no company AND no hospital (truly orphan, cannot be auto-linked)
  let orphanLeads: any[] = [];
  if (!params.q && !params.status && !params.sector && !params.nafSector && !params.region && !params.civility && page === 1) {
    try {
      orphanLeads = await prisma.lead.findMany({
        where: {
          companyId: null,
          OR: [{ hospital: null }, { hospital: "" }],
          ...(role === "SALES" && session?.user?.id ? { ownerId: session.user.id } : {}),
        },
        orderBy: { updatedAt: "desc" },
        take: 50,
        select: {
          id: true,
          firstName: true,
          lastName: true,
          specialty: true,
          status: true,
          city: true,
          region: true,
        },
      });
    } catch {
      /* ignore */
    }
  }

  const voiceOn = await voiceReady(session?.user?.id).catch(() => false);

  // Dernières demandes (particuliers compris) : la vue de travail quotidienne
  let recentLeads: any[] = [];
  if (!params.q && !params.sector && !params.nafSector && !params.civility && page === 1) {
    try {
      recentLeads = await prisma.lead.findMany({
        where: {
          ...(params.status ? { status: params.status as any } : { status: { notIn: ["LOST", "INACTIVE"] } }),
          ...(params.region ? { region: params.region } : {}),
          ...(role === "SALES" && session?.user?.id ? { ownerId: session.user.id } : {}),
        },
        orderBy: { createdAt: "desc" },
        take: 40,
        select: { id: true, firstName: true, lastName: true, companyName: true, clientType: true, status: true, city: true, postalCode: true, services: true, surfaceM2: true, distanceKm: true, phone: true, source: true, createdAt: true },
      });
    } catch {
      /* ignore */
    }
  }

  return (
    <div className="space-y-6">
      {recentLeads.length > 0 && (
        <Card>
          <CardContent className="p-0">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-black/5 px-4 py-3">
              <div>
                <p className="text-sm font-semibold">Dernières demandes et prospects actifs</p>
                <p className="text-xs text-muted-foreground">Particuliers et pros, du plus récent au plus ancien.</p>
              </div>
              {can(role, "call.log") && (voiceOn
                ? <CallSessionButton targets={recentLeads.filter((l) => l.phone).map((l) => ({ leadId: l.id, name: `${l.firstName ?? ""} ${l.lastName === "—" ? "" : l.lastName ?? ""}`.trim() || l.companyName || "Prospect", phone: l.phone, company: l.companyName }))} />
                : <SendToDialerButton leadIds={recentLeads.filter((l) => l.phone).map((l) => l.id)} label="Appeler cette liste" name={`Prospects actifs ${new Date().toLocaleDateString("fr-FR")}`} />)}
            </div>
            <div className="divide-y divide-black/5">
              {recentLeads.map((l) => (
                <Link key={l.id} href={`/leads/${l.id}`} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2.5 text-sm hover:bg-black/[0.03]">
                  <span className="min-w-[10rem] flex-1 font-medium">{l.firstName} {l.lastName === "—" ? "" : l.lastName}{l.companyName ? <span className="font-normal text-muted-foreground"> · {l.companyName}</span> : null}</span>
                  <span className="text-xs text-muted-foreground">{CLIENT_TYPE_META[l.clientType as keyof typeof CLIENT_TYPE_META]?.label}</span>
                  <span className="text-xs text-muted-foreground">{[l.postalCode, l.city].filter(Boolean).join(" ") || "—"}{l.distanceKm != null ? ` · ${l.distanceKm} km` : ""}</span>
                  <span className="max-w-[16rem] truncate text-xs text-muted-foreground">{l.services?.join(", ") || "—"}{l.surfaceM2 ? ` · ${l.surfaceM2} m²` : ""}</span>
                  <span className="text-xs text-muted-foreground">{fromNow(l.createdAt)}</span>
                  <LeadStatusBadge status={l.status} />
                </Link>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight">Entreprises prospectées</h1>
          <p className="text-sm text-muted-foreground">
            {total.toLocaleString()} entreprise{total > 1 ? "s" : ""} — cliquez pour voir les contacts
          </p>
        </div>
        <div className="flex gap-2">
          {can(role, "lead.create") && (
            <>
              <Button asChild variant="outline">
                <Link href="/leads/import"><Upload className="h-4 w-4" /> Importer</Link>
              </Button>
              <LinkedInExport />
              <Button asChild>
                <Link href="/leads/new"><Plus className="h-4 w-4" /> Nouveau prospect</Link>
              </Button>
            </>
          )}
        </div>
      </div>

      <Card>
        <CardContent className="p-4">
          <CompanySearchFilters />
        </CardContent>
      </Card>

      {companies.length === 0 ? (
        <EmptyState hasFilters={!!(params.q || params.status || params.sector || params.nafSector || params.region)} />
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {companies.map((c) => {
              const totalValue = c.deals.reduce((s: number, d: any) => s + (d.value || 0), 0);
              const openDeals = c.deals.filter((d: any) => d.stage !== "WON" && d.stage !== "LOST").length;
              // Compute status breakdown for the preview leads
              const statusCounts: Record<string, number> = {};
              for (const l of c.leads) statusCounts[l.status] = (statusCounts[l.status] || 0) + 1;
              const topStatuses = LEAD_STATUSES.filter((s) => statusCounts[s]).slice(0, 3);

              return (
                <Link
                  key={c.id}
                  href={`/companies/${c.id}${detailSearch ? `?${detailSearch}` : ""}`}
                  className="group flex flex-col rounded-2xl border border-black/5 bg-card/60 p-5 transition-all hover:border-gold-500/30 hover:shadow-lg hover:shadow-gold-500/5"
                >
                  {/* Header */}
                  <div className="flex items-start gap-3">
                    <Avatar className="h-11 w-11 ring-1 ring-black/10 shrink-0">
                      <AvatarFallback className="bg-gold-500/10 text-gold-600 font-semibold text-sm">
                        {initialsOf(c.name)}
                      </AvatarFallback>
                    </Avatar>
                    <div className="flex-1 min-w-0">
                      <p className="truncate font-medium leading-tight group-hover:text-gold-600 transition-colors">
                        {c.name}
                      </p>
                      <p className="mt-0.5 truncate text-xs text-muted-foreground">
                        {c.nafSector ?? c.sector ?? c.industry ?? "Secteur non renseigné"}
                      </p>
                      {c.siren && (
                        <p className="mt-1 flex items-center gap-1 font-mono text-[10px] text-gold-600">
                          SIREN {c.siren}
                          <PappersLink
                            href={pappersUrl(c.name, c.siren) ?? ""}
                            className="inline-flex items-center gap-0.5 text-[10px] text-muted-foreground hover:text-gold-600"
                          >
                            <ExternalLink className="h-3 w-3" /> Pappers
                          </PappersLink>
                        </p>
                      )}
                    </div>
                    <ChevronRight className="h-4 w-4 text-muted-foreground/50 group-hover:text-gold-500 transition-colors mt-0.5 shrink-0" />
                  </div>

                  {/* Location */}
                  {(c.city || c.region) && (
                    <div className="mt-3 flex items-center gap-1.5 text-xs text-muted-foreground">
                      <MapPin className="h-3 w-3 shrink-0" />
                      <span className="truncate">{[c.city, c.region].filter(Boolean).join(" · ")}</span>
                    </div>
                  )}

                  {/* Status pills */}
                  {topStatuses.length > 0 && (
                    <div className="mt-3 flex flex-wrap gap-1">
                      {topStatuses.map((s) => {
                        const meta = LEAD_STATUS_META[s];
                        return (
                          <span key={s} className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-medium ${meta.color}`}>
                            <span className={`h-1.5 w-1.5 rounded-full ${meta.dot}`} />
                            {statusCounts[s]} {meta.label}
                          </span>
                        );
                      })}
                    </div>
                  )}

                  {/* Preview contacts */}
                  {c.leads.length > 0 && (
                    <div className="mt-3 space-y-1.5">
                      {c.leads.slice(0, 3).map((l: any) => (
                        <div key={l.id} className="flex items-center justify-between gap-2 rounded-md bg-black/[0.02] px-2.5 py-1.5">
                          <div className="flex items-center gap-2 min-w-0">
                            <Avatar className="h-5 w-5 shrink-0">
                              <AvatarFallback className="text-[8px] bg-secondary">
                                {initialsOf(`${l.firstName} ${l.lastName}`)}
                              </AvatarFallback>
                            </Avatar>
                            <div className="min-w-0">
                              <p className="truncate text-[11px] font-medium">{l.firstName} {l.lastName}</p>
                              {l.specialty && <p className="truncate text-[10px] text-muted-foreground">{l.specialty}</p>}
                            </div>
                          </div>
                          <LeadStatusBadge status={l.status} />
                        </div>
                      ))}
                      {c._count.leads > 3 && (
                        <p className="text-[10px] text-muted-foreground pl-1">
                          +{c._count.leads - 3} autre{c._count.leads - 3 > 1 ? "s" : ""} contact{c._count.leads - 3 > 1 ? "s" : ""}
                        </p>
                      )}
                    </div>
                  )}

                  {/* Footer stats */}
                  <div className="mt-4 flex items-center justify-between border-t border-black/5 pt-3">
                    <div className="flex items-center gap-3 text-[11px] text-muted-foreground">
                      <span className="inline-flex items-center gap-1">
                        <Users className="h-3 w-3 text-gold-500" />
                        {c._count.leads} contact{c._count.leads > 1 ? "s" : ""}
                      </span>
                      {openDeals > 0 && (
                        <span className="inline-flex items-center gap-1">
                          <TrendingUp className="h-3 w-3 text-emerald-600" />
                          {openDeals} deal{openDeals > 1 ? "s" : ""}
                        </span>
                      )}
                    </div>
                    {totalValue > 0 && (
                      <span className="text-sm font-semibold text-gold-600">
                        {formatCurrency(totalValue)}
                      </span>
                    )}
                    {totalValue === 0 && (
                      <span className="text-[11px] text-muted-foreground">{fromNow(c.updatedAt)}</span>
                    )}
                  </div>
                </Link>
              );
            })}
          </div>

          {total > pageSize && (
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>
                {(page - 1) * pageSize + 1}–{Math.min(page * pageSize, total)} sur {total.toLocaleString()} entreprises
              </span>
              <LeadsPagination total={total} page={page} pageSize={pageSize} />
            </div>
          )}
        </>
      )}

      {/* Orphan leads: no company and no hospital field */}
      {orphanLeads.length > 0 && (
        <div className="space-y-3">
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-semibold text-muted-foreground uppercase tracking-wider">Sans entreprise</h2>
            <span className="rounded-full bg-black/10 px-2 py-0.5 text-[10px] text-muted-foreground">{orphanLeads.length}</span>
          </div>
          <Card>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-black/5 text-left text-[11px] uppercase tracking-wider text-muted-foreground">
                    <th className="px-4 py-2">Contact</th>
                    <th className="px-4 py-2">Secteur</th>
                    <th className="px-4 py-2">Localisation</th>
                    <th className="px-4 py-2">Statut</th>
                  </tr>
                </thead>
                <tbody>
                  {orphanLeads.map((l) => (
                    <tr key={l.id} className="group border-b border-black/5 last:border-b-0 hover:bg-black/[0.025] transition-colors">
                      <td className="px-4 py-2">
                        <Link href={`/leads/${l.id}${detailSearch ? `?${detailSearch}` : ""}`} className="flex items-center gap-2">
                          <div className="h-7 w-7 rounded-full bg-secondary flex items-center justify-center shrink-0">
                            <User className="h-3.5 w-3.5 text-muted-foreground" />
                          </div>
                          <span className="font-medium group-hover:text-gold-600 transition-colors">{l.firstName} {l.lastName}</span>
                        </Link>
                      </td>
                      <td className="px-4 py-2 text-muted-foreground text-xs">{l.specialty ?? "—"}</td>
                      <td className="px-4 py-2 text-muted-foreground text-xs">
                        {[l.city, l.region].filter(Boolean).join(" · ") || "—"}
                      </td>
                      <td className="px-4 py-2"><LeadStatusBadge status={l.status} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}

function EmptyState({ hasFilters }: { hasFilters: boolean }) {
  return (
    <Card>
      <CardContent className="flex flex-col items-center justify-center py-16 text-center">
        <div className="rounded-full bg-gold-500/10 p-4 ring-1 ring-gold-500/20 mb-4">
          <Building2 className="h-7 w-7 text-gold-600" />
        </div>
        <h3 className="text-lg font-semibold">
          {hasFilters ? "Aucun entreprise pour ces filtres" : "Aucun entreprise enregistré"}
        </h3>
        <p className="mt-1 text-sm text-muted-foreground max-w-sm">
          {hasFilters
            ? "Essayez de modifier votre recherche ou réinitialisez les filtres."
            : "Importez des leads ou créez un entreprise pour commencer."}
        </p>
        <div className="mt-6 flex gap-2">
          <Button asChild variant="outline">
            <Link href="/leads/import"><Upload className="h-4 w-4" /> Importer</Link>
          </Button>
          <Button asChild>
            <Link href="/leads/new"><Plus className="h-4 w-4" /> Nouveau prospect</Link>
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
