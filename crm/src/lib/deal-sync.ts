import { prisma } from "@/lib/db";
import type { DealStage, LeadStatus } from "@prisma/client";
import { surfaceEstimate } from "@/lib/deal-value";

/**
 * Garde le pipeline aligné sur le parcours commercial :
 *   demande reçue (site, mail, appel)  → DISCOVERY   « Demande reçue »
 *   visite / étude planifiée           → QUALIFIED   « Étude / visite »
 *   devis envoyé                       → PROPOSAL    « Devis envoyé »
 *   relance / négociation              → NEGOTIATION
 *   chantier créé                      → WON         « Signé »
 * Une opportunité est créée si le prospect n'en a pas d'ouverte ; l'étape ne fait
 * qu'avancer (les déplacements manuels du kanban sont respectés).
 */

const STAGE_ORDER: DealStage[] = ["DISCOVERY", "QUALIFIED", "PROPOSAL", "NEGOTIATION", "WON"];
export const STAGE_LABEL: Record<DealStage, string> = {
  DISCOVERY: "Demande reçue", QUALIFIED: "Étude / visite", PROPOSAL: "Devis envoyé", NEGOTIATION: "Relance", WON: "Signé", LOST: "Perdu",
};
const STAGE_PROBABILITY: Record<DealStage, number> = { DISCOVERY: 20, QUALIFIED: 40, PROPOSAL: 60, NEGOTIATION: 75, WON: 100, LOST: 0 };
const STATUS_FOR_STAGE: Partial<Record<DealStage, LeadStatus>> = {
  DISCOVERY: "INTERESTED", QUALIFIED: "BOOKED_CALL", PROPOSAL: "NEGOTIATION", NEGOTIATION: "NEGOTIATION", WON: "WON",
};
const STATUS_ORDER: LeadStatus[] = ["NEW", "CONTACTED", "REPLIED", "INTERESTED", "BOOKED_CALL", "NEGOTIATION", "WON"];

const rank = (s: DealStage) => STAGE_ORDER.indexOf(s);
const statusRank = (s: LeadStatus) => STATUS_ORDER.indexOf(s);

/** Titre lisible : « Démoussage toiture — Dupont, Margny-lès-Compiègne (120 m²) ». */
export function dealTitle(lead: { firstName: string; lastName: string; companyName?: string | null; city?: string | null; services?: string[]; surfaceM2?: number | null }) {
  const who = lead.companyName || `${lead.firstName} ${lead.lastName}`.trim();
  const what = lead.services?.length ? lead.services.join(" + ") : "Nettoyage par drone";
  return `${what} — ${who}${lead.city ? `, ${lead.city}` : ""}${lead.surfaceM2 ? ` (${lead.surfaceM2} m²)` : ""}`;
}

export async function advanceDealForLead(leadId: string, target: DealStage, actorId?: string | null, hint?: { title?: string; value?: number }) {
  try {
    const lead = await prisma.lead.findUnique({
      where: { id: leadId },
      select: { id: true, firstName: true, lastName: true, companyName: true, city: true, services: true, surfaceM2: true, status: true, ownerId: true, companyId: true },
    });
    if (!lead) return;
    const estimate = surfaceEstimate(lead);
    const title = hint?.title || dealTitle(lead);
    const value = Math.round(hint?.value ?? estimate.value);
    let deal = await prisma.deal.findFirst({ where: { leadId, stage: { notIn: ["WON", "LOST"] } }, orderBy: { createdAt: "asc" } });
    if (!deal) {
      deal = await prisma.deal.create({
        data: {
          title, stage: target, probability: STAGE_PROBABILITY[target], value,
          services: lead.services, surfaceM2: lead.surfaceM2,
          leadId, companyId: lead.companyId, ownerId: lead.ownerId ?? actorId ?? null,
          ...(target === "WON" ? { signedAt: new Date() } : {}),
        },
      });
      await prisma.activity.create({
        data: { type: "SYSTEM", title: `Opportunité créée (${STAGE_LABEL[target]})`, description: `${deal.title}${deal.value ? ` — ~${deal.value} € HT` : ` — ${estimate.label}`}`, leadId, dealId: deal.id, userId: actorId ?? null },
      });
    } else {
      const patch: { stage?: DealStage; probability?: number; value?: number; signedAt?: Date } = {};
      if (rank(target) > rank(deal.stage)) { patch.stage = target; patch.probability = STAGE_PROBABILITY[target]; if (target === "WON") patch.signedAt = new Date(); }
      if (!deal.value && value) patch.value = value;
      if (Object.keys(patch).length) {
        await prisma.deal.update({ where: { id: deal.id }, data: patch });
        if (patch.stage) await prisma.activity.create({
          data: { type: "DEAL_STAGE_CHANGE", title: `Pipeline : ${STAGE_LABEL[deal.stage]} → ${STAGE_LABEL[target]}`, description: deal.title, leadId, dealId: deal.id, userId: actorId ?? null },
        });
      }
    }
    const wanted = STATUS_FOR_STAGE[target];
    if (wanted && !["LOST", "INACTIVE", "WON"].includes(lead.status) && statusRank(wanted) > statusRank(lead.status)) {
      await prisma.lead.update({ where: { id: leadId }, data: { status: wanted } });
    }
  } catch (e) {
    console.error("[deal-sync]", e); // ne bloque jamais l'appelant
  }
}

/**
 * Recalcule l'étape à partir de ce qui existe déjà sur la fiche (bouton « Mettre à jour le pipeline »).
 * Renvoie l'étape obtenue, ou null si rien ne justifie encore une opportunité.
 */
export async function syncDealForLead(leadId: string, actorId?: string | null): Promise<DealStage | null> {
  const [lead, interventions, quoted, appointments] = await Promise.all([
    prisma.lead.findUnique({ where: { id: leadId }, select: { services: true, quoteRef: true, status: true } }),
    prisma.intervention.count({ where: { leadId, status: { not: "CANCELED" } } }),
    prisma.deal.count({ where: { leadId, quoteSentAt: { not: null } } }),
    prisma.appointment.count({ where: { leadId } }),
  ]);
  if (!lead) return null;
  const stage: DealStage | null =
    interventions ? "WON"
    : quoted ? "PROPOSAL"
    : appointments ? "QUALIFIED"
    : lead.services.length || lead.quoteRef || ["INTERESTED", "BOOKED_CALL", "NEGOTIATION"].includes(lead.status) ? "DISCOVERY"
    : null;
  if (!stage) return null;
  await advanceDealForLead(leadId, stage, actorId);
  return stage;
}
