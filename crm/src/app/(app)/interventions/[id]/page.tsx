import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Phone, MapPin } from "lucide-react";
import { prisma } from "@/lib/db";
import { auth } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { InterventionForm } from "@/components/interventions/intervention-form";
import { INTERVENTION_STATUS_META } from "@/lib/constants";
import { ReportReviewCard } from "@/components/interventions/report-review-card";
import { reviewMessage, reviewSettings } from "@/lib/intervention-report";
import { docsWhere, readinessOf } from "@/lib/compliance";
import { kindsFor } from "@/lib/compliance-catalog";
import { ReadinessCard } from "@/components/compliance/readiness-card";
import { DocumentsCard } from "@/components/compliance/documents-card";
import { DroneSelect } from "@/components/compliance/drone-select";
import type { Role } from "@prisma/client";

export const dynamic = "force-dynamic";

/** Date en heure de Paris au format attendu par <input type="datetime-local">. */
function toLocalInput(d: Date | null) {
  if (!d) return "";
  const parts = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).format(d);
  return parts.replace(" ", "T");
}

export default async function InterventionPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await auth();
  const role = session?.user?.role as Role | undefined;
  if (!can(role, "intervention.read")) return <p className="text-sm text-muted-foreground">Accès refusé.</p>;
  const i = await prisma.intervention.findUnique({ where: { id }, include: { lead: true, deal: { select: { id: true, title: true, value: true, quoteNumber: true } }, crew: { select: { id: true } } } });
  if (!i) notFound();
  const meta = INTERVENTION_STATUS_META[i.status];
  const where = [i.address, i.postalCode, i.city].filter(Boolean).join(" ");
  const { googleReviewUrl } = await reviewSettings();
  const done = ["DONE", "INVOICED", "PAID"].includes(i.status);
  const [readiness, drones, docs] = await Promise.all([
    readinessOf(i).catch(() => null),
    prisma.drone.findMany({ where: { status: { not: "RETIRED" } }, orderBy: { name: "asc" }, select: { id: true, name: true, status: true } }).catch(() => []),
    docsWhere({ interventionId: i.id }).catch(() => []),
  ]);
  const missing = [!i.fieldReport?.trim() && "le compte rendu", !i.products?.trim() && "les produits", !i.afterPhotosUrl && "les photos après"].filter(Boolean) as string[];

  return (
    <div className="space-y-6">
      <Link href="/interventions" className="inline-flex items-center gap-2 text-xs text-muted-foreground hover:text-foreground"><ArrowLeft className="h-3.5 w-3.5" /> Retour aux chantiers</Link>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="font-display text-2xl font-semibold tracking-tight">Chantier n° {i.number}</h1>
        <span className={`rounded px-2 py-0.5 text-xs ${meta.color}`}>{meta.label}</span>
      </div>
      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardContent className="p-5">
            {can(role, "intervention.write") ? (
              <InterventionForm id={i.id} leadId={i.leadId} initial={{
                title: i.title, status: i.status, services: i.services, surfaceM2: i.surfaceM2, address: i.address ?? "", postalCode: i.postalCode ?? "",
                city: i.city ?? "", scheduledAt: toLocalInput(i.scheduledAt), durationMin: i.durationMin, amountHt: i.amountHt, vatRate: i.vatRate,
                invoiceRef: i.invoiceRef ?? "", flightZone: i.flightZone ?? "", authorization: i.authorization ?? "", products: i.products ?? "",
                weatherNote: i.weatherNote ?? "", beforePhotosUrl: i.beforePhotosUrl ?? "", afterPhotosUrl: i.afterPhotosUrl ?? "", notes: i.notes ?? "", pilotId: i.pilotId ?? "", crewIds: i.crew.map((c) => c.id),
              }} />
            ) : <p className="text-sm">{i.title}</p>}
          </CardContent>
        </Card>
        <div className="space-y-4">
          {!done && i.status !== "CANCELED" && readiness && <ReadinessCard ready={readiness.ready} issues={readiness.issues} at={i.scheduledAt} />}
          <Card>
            <CardHeader className="pb-2"><CardTitle className="text-sm">Drone</CardTitle></CardHeader>
            <CardContent className="space-y-1.5">
              <DroneSelect interventionId={i.id} value={i.droneId} drones={drones} disabled={!can(role, "intervention.write")} />
              {drones.length === 0 && <p className="text-xs text-muted-foreground">Ajoutez la flotte dans <Link href="/conformite/drones" className="underline">Conformité</Link>.</p>}
            </CardContent>
          </Card>
          <DocumentsCard title="Documents du chantier" docs={docs} kinds={kindsFor("INTERVENTION")} target={{ interventionId: i.id }}
            manage={can(role, "lead.update")} canUpload={can(role, "lead.update")} empty="Zone de vol, déclaration, analyse de risques, fiches produits…" />
          <ReportReviewCard id={i.id} done={done} canWrite={can(role, "intervention.write")} canSettings={can(role, "settings.write")}
            email={i.lead?.email ?? null} phone={i.lead?.phone ?? null} reviewUrl={googleReviewUrl}
            smsText={googleReviewUrl ? reviewMessage(i.lead, googleReviewUrl) : null}
            reportSentAt={i.reportSentAt?.toISOString() ?? null} reviewRequestedAt={i.reviewRequestedAt?.toISOString() ?? null} missing={missing} />
          {i.lead && (
            <Card>
              <CardHeader><CardTitle className="text-sm">Client</CardTitle></CardHeader>
              <CardContent className="space-y-2 text-sm">
                <Link href={`/leads/${i.lead.id}`} className="font-medium hover:text-gold-600">{i.lead.firstName} {i.lead.lastName}</Link>
                {i.lead.companyName && <p className="text-muted-foreground">{i.lead.companyName}</p>}
                {i.lead.phone && <a href={`tel:${i.lead.phone}`} className="flex items-center gap-2 text-sky-700 hover:underline"><Phone className="h-3.5 w-3.5" /> {i.lead.phone}</a>}
              </CardContent>
            </Card>
          )}
          {(i.fieldReport || i.startedAt) && (
            <Card>
              <CardHeader><CardTitle className="text-sm">Compte rendu de l’équipe</CardTitle></CardHeader>
              <CardContent className="space-y-1 text-sm">
                {i.startedAt && <p className="text-xs text-muted-foreground">Démarré le {i.startedAt.toLocaleString("fr-FR", { timeZone: "Europe/Paris", dateStyle: "short", timeStyle: "short" })}{i.doneAt ? ` · terminé le ${i.doneAt.toLocaleString("fr-FR", { timeZone: "Europe/Paris", dateStyle: "short", timeStyle: "short" })}` : ""}</p>}
                {i.fieldReport && <p className="whitespace-pre-wrap">{i.fieldReport}</p>}
              </CardContent>
            </Card>
          )}
          {where && (
            <Card>
              <CardHeader><CardTitle className="text-sm">Sur place</CardTitle></CardHeader>
              <CardContent className="space-y-2 text-sm">
                <p className="flex items-start gap-2"><MapPin className="mt-0.5 h-3.5 w-3.5" /> {where}</p>
                <a className="block text-sky-700 hover:underline" target="_blank" rel="noreferrer" href={`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(where)}`}>Itinéraire</a>
                <Link className="block text-sky-700 hover:underline" href={`/mes-chantiers/${i.id}`}>Vue équipe terrain</Link>
                <a className="block text-sky-700 hover:underline" target="_blank" rel="noreferrer" href={`https://www.geoportail.gouv.fr/donnees/restrictions-uas-categorie-ouverte-et-aeromodelisme`}>Restrictions drones (Géoportail)</a>
                <a className="block text-sky-700 hover:underline" target="_blank" rel="noreferrer" href={`https://meteofrance.com/`}>Météo-France</a>
              </CardContent>
            </Card>
          )}
          {i.deal && (
            <Card>
              <CardHeader><CardTitle className="text-sm">Opportunité</CardTitle></CardHeader>
              <CardContent className="text-sm">
                <Link href={`/pipeline?deal=${i.deal.id}`} className="hover:text-gold-600">{i.deal.title}</Link>
                {i.deal.quoteNumber && <p className="text-xs text-muted-foreground">Devis {i.quoteId ? <Link href={`/quotes/${i.quoteId}`} className="underline">{i.deal.quoteNumber}</Link> : i.deal.quoteNumber}</p>}
              </CardContent>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
