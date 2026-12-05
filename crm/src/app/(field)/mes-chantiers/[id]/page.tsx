import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, BookOpenCheck, CalendarClock, MapPin, MessageSquare, Navigation, Phone, User, Users, Wind, ShieldCheck, FlaskConical, Image as ImageIcon, FileCheck2 } from "lucide-react";
import { departureSms } from "@/lib/field-process";
import { prisma } from "@/lib/db";
import { auth } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { assignedTo } from "@/lib/team";
import { INTERVENTION_STATUS_META } from "@/lib/constants";
import { FieldActions } from "@/components/field/field-actions";
import { readinessOf } from "@/lib/compliance";
import type { Role } from "@prisma/client";

export const dynamic = "force-dynamic";

const fmt = (d: Date, o: Intl.DateTimeFormatOptions) => d.toLocaleString("fr-FR", { ...o, timeZone: "Europe/Paris" });

/** Fiche chantier pour l'équipe sur place : quand, où, pour qui, consignes. Pas de montants. */
export default async function MyInterventionPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await auth();
  const me = session!.user.id;
  const role = session!.user.role as Role;
  // Les administrateurs voient toutes les fiches (lien des invitations d'agenda) ; les autres, les leurs
  const scope = can(role, "intervention.write") && role !== "OPERATOR" ? {} : assignedTo(me);
  const i = await prisma.intervention.findFirst({
    where: { id, ...scope },
    select: {
      id: true, number: true, title: true, status: true, scheduledAt: true, durationMin: true, address: true, postalCode: true, city: true,
      services: true, surfaceM2: true, flightZone: true, authorization: true, products: true, weatherNote: true, notes: true,
      beforePhotosUrl: true, afterPhotosUrl: true, fieldReport: true, startedAt: true, doneAt: true,
      lead: { select: { firstName: true, lastName: true, companyName: true, phone: true, building: true, material: true } },
      pilot: { select: { id: true, name: true, phone: true } },
      crew: { select: { id: true, name: true, phone: true } },
      pilotId: true, droneId: true, drone: { select: { name: true } },
    },
  });
  if (!i) notFound();
  // Papiers à présenter sur place : attestations de l'entreprise, du drone et du chantier marquées « équipe »
  const [boardDocs, readiness] = await Promise.all([
    prisma.complianceDocument.findMany({
      where: { status: "VALID", visibleToTeam: true, fileName: { not: null }, OR: [{ scope: "COMPANY" }, { interventionId: i.id }, ...(i.droneId ? [{ droneId: i.droneId }] : [])] },
      orderBy: [{ scope: "asc" }, { createdAt: "desc" }], take: 40, select: { id: true, title: true, expiresAt: true, scope: true },
    }).catch(() => []),
    ["DONE", "INVOICED", "PAID", "CANCELED"].includes(i.status) ? null : readinessOf(i).catch(() => null),
  ]);
  const meta = INTERVENTION_STATUS_META[i.status];
  const where = [i.address, i.postalCode, i.city].filter(Boolean).join(" ");
  const team = [i.pilot ? { ...i.pilot, lead: true } : null, ...i.crew.map((c) => ({ ...c, lead: false }))].filter((p): p is NonNullable<typeof p> => Boolean(p));
  const prep = [
    { icon: ShieldCheck, label: "Zone de vol", value: i.flightZone },
    { icon: ShieldCheck, label: "Déclaration / autorisation", value: i.authorization },
    { icon: FlaskConical, label: "Produit(s) et dosage", value: i.products },
    { icon: Wind, label: "Météo", value: i.weatherNote },
  ].filter((p) => p.value);

  return (
    <div className="space-y-5">
      <Link href="/mes-chantiers" className="inline-flex items-center gap-1.5 text-xs text-muted-foreground"><ArrowLeft className="h-3.5 w-3.5" /> Mes chantiers</Link>
      <div className="space-y-1">
        <div className="flex items-center gap-2"><span className={`rounded px-2 py-0.5 text-xs ${meta.color}`}>{meta.label}</span><span className="text-xs text-muted-foreground">Chantier n° {i.number}</span></div>
        <h1 className="font-display text-xl font-semibold">{i.title}</h1>
        <p className="text-sm text-muted-foreground">{[i.services.join(", "), i.surfaceM2 ? `${i.surfaceM2} m²` : null, i.lead?.building, i.lead?.material].filter(Boolean).join(" · ")}</p>
      </div>

      <Link href={`/process-intervention?chantier=${i.id}${i.surfaceM2 ? `&m2=${i.surfaceM2}` : ""}`} className="flex items-center gap-3 rounded-xl bg-navy-900 p-4 text-white">
        <BookOpenCheck className="h-6 w-6 shrink-0 text-gold-300" />
        <span className="min-w-0 flex-1"><span className="block text-sm font-semibold">Process d’intervention et dosage Dalep</span><span className="block text-xs text-navy-200">{i.surfaceM2 ? `Quantités calculées pour ${i.surfaceM2} m²` : "Check-list de la veille au rangement"}</span></span>
      </Link>

      <section className="space-y-3 rounded-xl border border-black/5 bg-card p-4">
        <p className="flex items-center gap-2 text-sm font-medium"><CalendarClock className="h-4 w-4 text-gold-600" />
          {i.scheduledAt ? `${fmt(i.scheduledAt, { weekday: "long", day: "numeric", month: "long" })}, ${fmt(i.scheduledAt, { hour: "2-digit", minute: "2-digit" })} – ${fmt(new Date(i.scheduledAt.getTime() + i.durationMin * 60_000), { hour: "2-digit", minute: "2-digit" })}` : "Date à fixer"}
        </p>
        <p className="flex items-start gap-2 text-sm"><MapPin className="mt-0.5 h-4 w-4 shrink-0 text-gold-600" /> {where || "Adresse à venir"}</p>
        {where && (
          <div className="grid grid-cols-2 gap-2">
            <a className="flex items-center justify-center gap-1.5 rounded-lg bg-gold-500 px-3 py-2.5 text-sm font-medium text-white" target="_blank" rel="noreferrer" href={`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(where)}`}><Navigation className="h-4 w-4" /> Google Maps</a>
            <a className="flex items-center justify-center gap-1.5 rounded-lg border border-black/10 px-3 py-2.5 text-sm font-medium" target="_blank" rel="noreferrer" href={`https://waze.com/ul?q=${encodeURIComponent(where)}&navigate=yes`}><Navigation className="h-4 w-4" /> Waze</a>
          </div>
        )}
      </section>

      {i.lead && (
        <section className="space-y-2 rounded-xl border border-black/5 bg-card p-4">
          <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Client</p>
          <p className="flex items-center gap-2 text-sm"><User className="h-4 w-4 text-muted-foreground" /> {i.lead.firstName} {i.lead.lastName}{i.lead.companyName ? ` — ${i.lead.companyName}` : ""}</p>
          {i.lead.phone && <a href={`tel:${i.lead.phone}`} className="flex items-center gap-2 text-sm font-medium text-sky-700"><Phone className="h-4 w-4" /> {i.lead.phone}</a>}
          {i.lead.phone && ["SCHEDULED", "WEATHER_HOLD", "TO_SCHEDULE"].includes(i.status) && (
            <a href={`sms:${i.lead.phone.replace(/\s/g, "")}?&body=${encodeURIComponent(departureSms(i.lead.firstName))}`} className="mt-1 flex items-center justify-center gap-1.5 rounded-lg border border-sky-200 bg-sky-50 px-3 py-2.5 text-sm font-medium text-sky-800"><MessageSquare className="h-4 w-4" /> Prévenir le client que je pars</a>
          )}
        </section>
      )}

      {team.length > 0 && (
        <section className="space-y-2 rounded-xl border border-black/5 bg-card p-4">
          <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground"><Users className="h-3.5 w-3.5" /> Équipe</p>
          {team.map((p) => (
            <div key={p.id} className="flex items-center justify-between text-sm">
              <span>{p.name}{p.lead ? " (responsable)" : ""}{p.id === me ? " · moi" : ""}</span>
              {p.phone && p.id !== me && <a href={`tel:${p.phone}`} className="text-sky-700">{p.phone}</a>}
            </div>
          ))}
        </section>
      )}

      {(prep.length > 0 || i.notes) && (
        <section className="space-y-2 rounded-xl border border-black/5 bg-card p-4">
          <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Consignes</p>
          {prep.map((p) => <p key={p.label} className="flex items-start gap-2 text-sm"><p.icon className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" /> <span><span className="text-muted-foreground">{p.label} : </span>{p.value}</span></p>)}
          {i.notes && <p className="whitespace-pre-wrap text-sm">{i.notes}</p>}
          <a className="block text-xs text-sky-700" target="_blank" rel="noreferrer" href="https://www.geoportail.gouv.fr/donnees/restrictions-uas-categorie-ouverte-et-aeromodelisme">Restrictions drones (Géoportail)</a>
        </section>
      )}

      <section className="space-y-2 rounded-xl border border-black/5 bg-card p-4">
        <h2 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground"><FileCheck2 className="h-3.5 w-3.5" /> Papiers à bord{i.drone ? ` · ${i.drone.name}` : ""}</h2>
        {readiness && !readiness.ready && (
          <div className="rounded-lg bg-rose-500/10 p-3 text-xs text-rose-800">
            <p className="font-semibold">Ne pas voler avant d’avoir réglé :</p>
            {readiness.issues.filter((x) => x.level === "block").slice(0, 6).map((x, n) => <p key={n}>· {x.who} : {x.label}</p>)}
          </div>
        )}
        {readiness?.ready && <p className="text-xs text-emerald-700">Documents en règle pour la date du chantier.</p>}
        {boardDocs.length === 0 ? <p className="text-sm text-muted-foreground">Aucune attestation partagée pour l’instant.</p> : boardDocs.map((d) => (
          <a key={d.id} href={`/api/documents/${d.id}/file`} target="_blank" rel="noreferrer" className="flex items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-sm text-sky-700 hover:bg-sky-500/10">
            <span className="min-w-0 break-words">{d.title}</span>
            {d.expiresAt && <span className="shrink-0 text-[11px] text-muted-foreground">jusqu’au {d.expiresAt.toLocaleDateString("fr-FR", { timeZone: "Europe/Paris" })}</span>}
          </a>
        ))}
      </section>

      {(i.beforePhotosUrl || i.afterPhotosUrl) && (
        <section className="flex gap-3 text-sm">
          {i.beforePhotosUrl && <a href={i.beforePhotosUrl} target="_blank" rel="noreferrer" className="flex items-center gap-1.5 text-sky-700"><ImageIcon className="h-4 w-4" /> Photos avant</a>}
          {i.afterPhotosUrl && <a href={i.afterPhotosUrl} target="_blank" rel="noreferrer" className="flex items-center gap-1.5 text-sky-700"><ImageIcon className="h-4 w-4" /> Photos après</a>}
        </section>
      )}

      <FieldActions id={i.id} status={i.status} initial={{ fieldReport: i.fieldReport ?? "", beforePhotosUrl: i.beforePhotosUrl ?? "", afterPhotosUrl: i.afterPhotosUrl ?? "" }} />
    </div>
  );
}
