import Link from "next/link";
import { Building2, Globe, MapPin, Users, Plus, TrendingUp, ExternalLink } from "lucide-react";
import { prisma } from "@/lib/db";
import { auth } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { formatCurrency, initialsOf, pappersUrl } from "@/lib/utils";
import { PappersLink } from "@/components/pappers-link";
import type { Role } from "@prisma/client";

export default async function CompaniesPage() {
  const session = await auth();
  const role = session?.user?.role as Role | undefined;

  let companies: any[] = [];
  try {
    companies = await prisma.company.findMany({
      orderBy: { updatedAt: "desc" },
      take: 100,
      include: {
        _count: { select: { leads: true, deals: true } },
        owner: { select: { name: true, image: true } },
        deals: { select: { value: true } },
      },
    });
  } catch {
    companies = [];
  }

  return (
    <div className="space-y-6">
      <div className="flex items-end justify-between">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight">Établissements</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Hôpitaux, cliniques, groupes médicaux et cabinets
          </p>
        </div>
        <Button asChild disabled={!can(role, "company.write")}>
          <Link href="/companies/new"><Plus className="h-4 w-4" /> Nouvel établissement</Link>
        </Button>
      </div>

      {companies.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-16 text-center">
            <Building2 className="mb-3 h-10 w-10 text-muted-foreground" />
            <p className="font-medium">Aucun établissement enregistré</p>
            <p className="mt-1 text-sm text-muted-foreground">
              Importe ou crée des sociétés pour structurer ta prospection.
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {companies.map((c) => {
            const totalDeals = c.deals.reduce((s: number, d: { value: number }) => s + d.value, 0);
            return (
              <Link
                key={c.id}
                href={`/companies/${c.id}`}
                className="group rounded-2xl border border-black/5 bg-card/60 p-5 transition-all hover:border-gold-500/30 hover:shadow-lg hover:shadow-gold-500/5"
              >
                <div className="flex items-start gap-3">
                  <Avatar className="h-11 w-11 ring-1 ring-black/10">
                    <AvatarFallback className="bg-gold-500/10 text-gold-600 font-semibold">
                      {initialsOf(c.name)}
                    </AvatarFallback>
                  </Avatar>
                  <div className="flex-1 min-w-0">
                    <p className="truncate font-medium leading-tight group-hover:text-gold-600">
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
                </div>

                <div className="mt-4 space-y-1.5 text-xs text-muted-foreground">
                  {(c.city || c.region) && (
                    <div className="flex items-center gap-1.5">
                      <MapPin className="h-3 w-3" />
                      <span>{[c.city, c.region].filter(Boolean).join(" · ")}</span>
                    </div>
                  )}
                  {c.website && (
                    <div className="flex items-center gap-1.5">
                      <Globe className="h-3 w-3" />
                      <span className="truncate">{c.website.replace(/^https?:\/\//, "")}</span>
                    </div>
                  )}
                </div>

                <div className="mt-4 flex items-center justify-between border-t border-black/5 pt-3">
                  <div className="flex items-center gap-3 text-[11px] text-muted-foreground">
                    <span className="inline-flex items-center gap-1">
                      <Users className="h-3 w-3 text-gold-500" />
                      {c._count.leads}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <TrendingUp className="h-3 w-3 text-gold-500" />
                      {c._count.deals}
                    </span>
                  </div>
                  <span className="text-sm font-semibold text-gold-600">
                    {formatCurrency(totalDeals)}
                  </span>
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
