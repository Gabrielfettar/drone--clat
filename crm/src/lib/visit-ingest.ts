import { prisma } from "@/lib/db";

/**
 * Données de visite jointes par le site à une demande, uniquement quand le visiteur a accepté
 * l'usage « Préparer votre demande » du bandeau (voir src/lib/visit-report.ts du site) :
 * ville estimée d'après la connexion (jamais l'adresse IP), appareil, visites, pages vues, actions.
 */
export type VisitFields = {
  visitConsent?: string; visitSummary?: string; visitDevice?: string;
  visitorCity?: string; visitorRegion?: string; visitorDepartment?: string; visitorPostalCode?: string;
  visitorLat?: number; visitorLng?: number; visitorDistanceKm?: number;
  visitCount?: number; visitFirstAt?: string; visitPageCount?: number; visitSeconds?: number;
  visitInterests?: string[]; visitFirstSource?: string; visitZoneChecked?: string[];
};

const num = (x: unknown) => (typeof x === "number" && Number.isFinite(x) ? x : typeof x === "string" && x.trim() && Number.isFinite(Number(x)) ? Number(x) : null);

/** Signaux d'intérêt lisibles, pour l'équipe commerciale. */
export function visitSignals(v: VisitFields) {
  const out: string[] = [];
  const visits = num(v.visitCount) ?? 0, seconds = num(v.visitSeconds) ?? 0, km = num(v.visitorDistanceKm);
  if (visits > 1) out.push(`revenu ${visits} fois`);
  if (seconds >= 180) out.push(`${Math.round(seconds / 60)} min sur le site`);
  if (v.visitZoneChecked?.length) out.push("a vérifié sa zone");
  if (km != null && km > 200) out.push("connexion hors zone des 200 km");
  return out;
}

/**
 * Rattache la visite à la fiche : activité « Parcours sur le site », étiquettes, et ville estimée
 * si la demande ne donne aucune adresse (brochure, rappel sans code postal, message).
 * Jamais bloquant pour l'enregistrement de la demande.
 */
export async function applyVisit(leadId: string, v: VisitFields, opts: { ref?: string } = {}) {
  if (v.visitConsent !== "oui") return;
  try {
    const lead = await prisma.lead.findUnique({ where: { id: leadId }, select: { city: true, postalCode: true, streetAddress: true, latitude: true, tags: true } });
    if (!lead) return;
    const lat = num(v.visitorLat), lng = num(v.visitorLng), km = num(v.visitorDistanceKm);
    const useCity = Boolean(v.visitorCity && !lead.city && !lead.postalCode && !lead.streetAddress);
    const tags = new Set(lead.tags);
    tags.add("visite-suivie");
    if (useCity) tags.add("ville-estimee");
    if ((num(v.visitCount) ?? 0) > 1) tags.add("visiteur-recurrent");

    await prisma.lead.update({
      where: { id: leadId },
      data: {
        tags: [...tags],
        ...(useCity ? {
          city: v.visitorCity!.slice(0, 120), region: v.visitorRegion?.slice(0, 120) || undefined,
          ...(lead.latitude == null && lat != null && lng != null ? { latitude: lat, longitude: lng, distanceKm: km != null ? Math.round(km) : undefined } : {}),
        } : {}),
      },
    });

    const signals = visitSignals(v);
    const description = [
      useCity ? `Ville reprise sur la fiche (estimée, à confirmer avec le client) : ${v.visitorCity}${v.visitorDepartment ? `, ${v.visitorDepartment}` : ""}.` : "",
      signals.length ? `Signaux : ${signals.join(", ")}.` : "",
      v.visitSummary ?? "",
    ].filter(Boolean).join("\n");
    await prisma.activity.create({
      data: {
        type: "SYSTEM",
        title: `Parcours sur le site${v.visitorCity ? ` — ${v.visitorCity}` : ""}${signals.length ? ` (${signals[0]})` : ""}`,
        description: description.slice(0, 8000),
        leadId,
        metadata: {
          visit: true, quoteRef: opts.ref ?? null, consent: true,
          city: v.visitorCity ?? null, department: v.visitorDepartment ?? null, region: v.visitorRegion ?? null, postalCode: v.visitorPostalCode ?? null,
          distanceKm: km, device: v.visitDevice ?? null, visits: num(v.visitCount), firstVisitAt: v.visitFirstAt ?? null,
          pages: num(v.visitPageCount), seconds: num(v.visitSeconds), interests: v.visitInterests ?? [], firstSource: v.visitFirstSource ?? null,
          zoneChecked: v.visitZoneChecked ?? [],
        },
      },
    });

    // La tâche créée pour cette demande reprend le résumé, pour l'avoir sous les yeux au moment d'appeler.
    const task = await prisma.task.findFirst({ where: { leadId, createdAt: { gte: new Date(Date.now() - 10 * 60_000) } }, orderBy: { createdAt: "desc" }, select: { id: true, description: true } });
    if (task) await prisma.task.update({ where: { id: task.id }, data: { description: `${task.description ?? ""}\n\nVisite sur le site (avec l'accord du visiteur) :\n${description}`.slice(0, 12000) } });
  } catch (e) {
    console.error("[visit-ingest] visite non rattachée:", (e as Error).message);
  }
}
