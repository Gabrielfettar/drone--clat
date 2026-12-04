import { prisma } from "@/lib/db";

/**
 * Contexte complet d'un prospect, en texte, pour les générations Claude
 * (relances, réponses mail). Tout est relu depuis la base : fiche, bien à traiter,
 * devis, chantiers, appels, notes, tâches et fil email.
 */
const cap = (s: string, n: number) => (s.length > n ? `${s.slice(0, n)}…` : s);
const day = (d: Date) => d.toLocaleDateString("fr-FR", { timeZone: "Europe/Paris" });
const dateTime = (d: Date) => d.toLocaleString("fr-FR", { timeZone: "Europe/Paris", dateStyle: "short", timeStyle: "short" });

export async function prospectContext(leadId: string) {
  const lead = await prisma.lead.findUniqueOrThrow({
    where: { id: leadId },
    include: {
      company: true,
      deals: { orderBy: { updatedAt: "desc" }, take: 5 },
      interventions: { orderBy: { createdAt: "desc" }, take: 5 },
      calls: { orderBy: { createdAt: "desc" }, take: 15 },
      activities: { orderBy: { createdAt: "desc" }, take: 30 },
      tasks: { orderBy: { createdAt: "desc" }, take: 15 },
      appointments: { orderBy: { startsAt: "desc" }, take: 5 },
      inboxMessages: { orderBy: { receivedAt: "desc" }, take: 20 },
    },
  });
  const c = lead.company;
  const parts: string[] = [];
  parts.push(`## Prospect
Nom : ${lead.title ?? ""} ${lead.firstName} ${lead.lastName}
Type de client : ${lead.clientType}${lead.jobTitle ? ` · Fonction : ${lead.jobTitle}` : ""}
Entreprise : ${c?.name ?? lead.companyName ?? "—"}
Adresse : ${[lead.streetAddress, lead.postalCode, lead.city].filter(Boolean).join(" ") || "—"}${lead.distanceKm != null ? ` (≈ ${lead.distanceKm} km de la base)` : ""}
Statut commercial : ${lead.status}${lead.notes ? `\nNotes de la fiche : ${cap(lead.notes, 4000)}` : ""}`);
  const property = [
    lead.building && `Bâtiment : ${lead.building}`,
    lead.services.length && `Prestations demandées : ${lead.services.join(", ")}`,
    lead.surfaceM2 && `Surface : ${lead.surfaceM2} m²`,
    lead.material && `Matériau : ${lead.material}`,
    lead.height && `Hauteur : ${lead.height}`,
    lead.condition && `État : ${lead.condition}`,
    lead.access && `Accès : ${lead.access}`,
    lead.photosUrl && `Photos : ${lead.photosUrl}`,
    lead.quoteRef && `Référence demande du site : ${lead.quoteRef}`,
  ].filter(Boolean);
  if (property.length) parts.push(`## Bien à traiter\n${property.join("\n")}`);
  if (lead.deals.length) parts.push(`## Devis / opportunités\n${lead.deals.map((d) => `- ${d.title} · ${d.stage} · ${d.value} € HT${d.quoteNumber ? ` · devis ${d.quoteNumber}` : ""}${d.quoteSentAt ? ` envoyé le ${day(d.quoteSentAt)}` : ""}`).join("\n")}`);
  if (lead.interventions.length) parts.push(`## Chantiers\n${lead.interventions.map((i) => `- ${i.title} · ${i.status}${i.scheduledAt ? ` · prévu le ${day(i.scheduledAt)}` : ""}${i.doneAt ? ` · réalisé le ${day(i.doneAt)}` : ""}`).join("\n")}`);
  if (lead.appointments.length) parts.push(`## Rendez-vous\n${lead.appointments.map((a) => `- ${dateTime(a.startsAt)} · ${a.title} · ${a.status}${a.meetNotes ? `\nCompte rendu${a.notesSource === "WISPR" ? " (Wispr Flow)" : ""} : ${cap(a.meetNotes, 6000)}` : ""}`).join("\n")}`);
  const calls = lead.calls.filter((call) => call.summary || call.notes || call.transcript);
  if (calls.length) parts.push(`## Appels (du plus récent au plus ancien)\n${calls.map((call) => `### Appel du ${day(call.createdAt)} (${Math.round(call.duration / 60)} min, ${call.outcomeLabel ?? call.outcome})${call.notes ? `\nNotes : ${cap(call.notes, 2000)}` : ""}${call.summary ? `\nRésumé : ${cap(call.summary, 3000)}` : ""}${call.transcript ? `\nTranscription : ${cap(call.transcript, 8000)}` : ""}`).join("\n\n")}`);
  if (lead.activities.length) parts.push(`## Notes et activités\n${lead.activities.map((a) => `- ${dateTime(a.createdAt)} · ${a.title}${a.description ? ` : ${cap(a.description, 1500)}` : ""}`).join("\n")}`);
  if (lead.tasks.length) parts.push(`## Tâches\n${lead.tasks.map((t) => `- ${dateTime(t.createdAt)} · ${t.title} · ${t.status}${t.description ? `\n${cap(t.description, 4000)}` : ""}`).join("\n")}`);
  const emails = [...lead.inboxMessages].reverse().map((m) => `### ${m.direction === "IN" ? "Reçu" : "Envoyé"} le ${dateTime(m.receivedAt)} — ${m.subject}\n${cap(m.text ?? m.snippet ?? "", 4000)}`);
  if (emails.length) parts.push(`## Fil email (du plus ancien au plus récent)\n${emails.join("\n\n")}`);
  return { lead, text: parts.join("\n\n") };
}
