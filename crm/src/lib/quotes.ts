import crypto from "node:crypto";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { advanceDealForLead } from "@/lib/deal-sync";
import { onInterventionCreated } from "@/lib/interventions";
import { isAutomationOn, recordAutomation } from "@/lib/automations";
import { pricingGrid } from "@/lib/deal-value";
import { computeTotals, quoteNumber, VAT_RATES } from "@/lib/quote-math";
import type { Prisma, Quote, QuoteStatus, Role } from "@prisma/client";

export const QUOTE_STATUS_LABEL: Record<QuoteStatus, string> = {
  DRAFT: "Brouillon", SENT: "Envoyé", ACCEPTED: "Accepté", DECLINED: "Refusé", CANCELED: "Annulé",
};

/** Un commercial ne voit que ses devis ; les autres rôles autorisés voient tout. */
export function quoteScope(role: Role | undefined | null, userId: string): Prisma.QuoteWhereInput {
  return role === "SALES" ? { ownerId: userId } : {};
}

// ─── Identité de l'entreprise (mentions obligatoires du devis) ───────────────
// Lue dans l'environnement : rien n'est inventé. Tant qu'il manque une mention
// obligatoire, le PDF est marqué « projet » et l'envoi au client est bloqué.
export function companyIdentity() {
  const env = (k: string) => (process.env[k] ?? "").trim();
  const vatFranchise = env("COMPANY_VAT_FRANCHISE") === "1";
  const id = {
    name: env("COMPANY_LEGAL_NAME"),
    tradeName: env("COMPANY_TRADE_NAME") || "Drone Éclat",
    address: env("COMPANY_ADDRESS"),
    siret: env("COMPANY_SIRET"),
    legalForm: env("COMPANY_LEGAL_FORM"), // ex. « EI », « SAS au capital de 1 000 € »
    vatNumber: env("COMPANY_VAT_NUMBER"),
    phone: env("COMPANY_PHONE"),
    email: env("COMPANY_EMAIL") || "contact@drone-eclat.fr",
    website: env("NEXT_PUBLIC_SITE_URL") || "https://drone-eclat.fr",
    insurance: env("COMPANY_INSURANCE"), // assureur et n° de contrat RC pro
    paymentTerms: env("QUOTE_PAYMENT_TERMS") || "Paiement à réception de facture, à l'issue de l'intervention.",
    vatFranchise,
  };
  const missing: string[] = [];
  if (!id.name) missing.push("COMPANY_LEGAL_NAME (raison sociale ou nom de l'entrepreneur)");
  if (!id.address) missing.push("COMPANY_ADDRESS (adresse du siège)");
  if (!id.siret) missing.push("COMPANY_SIRET");
  if (!id.legalForm) missing.push("COMPANY_LEGAL_FORM (ex. EI, SAS…)");
  if (!vatFranchise && !id.vatNumber) missing.push("COMPANY_VAT_NUMBER (ou COMPANY_VAT_FRANCHISE=1 si non assujetti)");
  return { ...id, missing, complete: missing.length === 0 };
}

export function defaultValidityDays() {
  const n = Number(process.env.QUOTE_VALIDITY_DAYS);
  return Number.isFinite(n) && n > 0 && n <= 365 ? Math.round(n) : 30;
}

export const DEFAULT_CONDITIONS = [
  "Intervention par drone relié au sol, réalisée par un télépilote, sous réserve de conditions météorologiques compatibles (vent, pluie, gel) ; en cas de report, une nouvelle date est proposée sans frais.",
  "Le vol reste soumis aux autorisations éventuellement nécessaires selon le lieu (espace aérien, agglomération, bâtiment protégé), obtenues par nos soins avant l'intervention.",
  "Le client signale avant l'intervention tout élément de couverture fragile ou endommagé.",
].join("\n");

// ─── Saisie ──────────────────────────────────────────────────────────────────
const txt = (max: number) => z.string().trim().max(max).nullable().optional();
export const lineInput = z.object({
  label: z.string().trim().min(1, "Libellé requis").max(200),
  description: txt(2000),
  quantity: z.number().min(0).max(1_000_000),
  unit: z.string().trim().min(1).max(20),
  unitPriceCents: z.number().int().min(0).max(100_000_000),
  discountPct: z.number().min(0).max(100).optional(),
});
export const quoteInput = z.object({
  title: z.string().trim().min(2).max(200).optional(),
  clientName: z.string().trim().min(1).max(200).optional(),
  clientCompany: txt(200), clientEmail: z.string().trim().email().max(200).nullable().optional().or(z.literal("").transform(() => null)),
  clientPhone: txt(40), clientAddress: txt(500),
  siteAddress: txt(300), sitePostalCode: txt(10), siteCity: txt(120),
  vatRate: z.number().refine((v) => (VAT_RATES as readonly number[]).includes(v), "Taux de TVA non proposé").optional(),
  discountPct: z.number().min(0).max(100).optional(),
  validUntil: z.string().datetime({ offset: true }).optional(),
  conditions: txt(10_000), internalNote: txt(10_000),
  lines: z.array(lineInput).max(60).optional(),
}).strict();
export type QuoteInput = z.infer<typeof quoteInput>;

/** Numéro suivant de l'année (DEV-AAAA-0001), dans la transaction de création. */
async function nextSeq(tx: Prisma.TransactionClient, year: number) {
  const last = await tx.quote.findFirst({ where: { year }, orderBy: { seq: "desc" }, select: { seq: true } });
  return (last?.seq ?? 0) + 1;
}

/** Crée le devis avec son numéro ; réessaie si deux devis sont créés au même instant. */
async function insertQuote(data: Omit<Prisma.QuoteUncheckedCreateInput, "number" | "year" | "seq" | "publicToken">, lines: Prisma.QuoteLineCreateManyQuoteInput[]) {
  const year = new Date().getFullYear();
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      return await prisma.$transaction(async (tx) => {
        const seq = await nextSeq(tx, year);
        return tx.quote.create({
          data: { ...data, year, seq, number: quoteNumber(year, seq), publicToken: crypto.randomBytes(24).toString("base64url"), lines: { createMany: { data: lines } } },
        });
      });
    } catch (e) {
      if ((e as { code?: string }).code !== "P2002" || attempt === 4) throw e;
    }
  }
  throw new Error("numérotation impossible");
}

function linesWithTotals(lines: z.infer<typeof lineInput>[]) {
  return lines.map((l, i) => {
    const t = computeTotals([l], 0, 0).lines[0];
    return { position: i, label: l.label, description: l.description ?? null, quantity: l.quantity, unit: l.unit, unitPriceCents: l.unitPriceCents, discountPct: l.discountPct ?? 0, totalHtCents: t };
  });
}

/** Lignes proposées à partir de la demande : une ligne par prestation, au m² si la surface est connue. */
function suggestedLines(lead: { services: string[]; surfaceM2: number | null }) {
  const grid = pricingGrid();
  const surface = lead.surfaceM2 && lead.surfaceM2 > 0 ? lead.surfaceM2 : null;
  const unitRate = surface ? (surface >= grid.largeFromM2 ? grid.largeRate : grid.smallRate) : 0;
  const services = lead.services.length ? lead.services : ["Nettoyage par drone"];
  return services.map((s) => ({
    label: s,
    description: null,
    quantity: surface ?? 1,
    unit: surface ? "m²" : "forfait",
    unitPriceCents: Math.round(unitRate * 100), // 0 tant qu'aucun tarif n'est réglé : à chiffrer
    discountPct: 0,
  }));
}

/** Brouillon prérempli depuis la fiche prospect (client, adresse du chantier, prestations). */
export async function createQuoteFromLead(leadId: string, actorId: string) {
  const lead = await prisma.lead.findUnique({ where: { id: leadId } });
  if (!lead) return null;
  const company = companyIdentity();
  const deal = await prisma.deal.findFirst({ where: { leadId, stage: { notIn: ["LOST"] } }, orderBy: { updatedAt: "desc" }, select: { id: true } });
  const lines = linesWithTotals(suggestedLines(lead));
  const vatRate = company.vatFranchise ? 0 : 20;
  const totals = computeTotals(lines, 0, vatRate);
  const who = lead.companyName || `${lead.firstName} ${lead.lastName}`.trim();
  const quote = await insertQuote({
    title: `${lead.services.length ? lead.services.join(" + ") : "Nettoyage par drone"}${lead.city ? ` — ${lead.city}` : ""}`,
    clientName: `${lead.title ? `${lead.title} ` : ""}${lead.firstName} ${lead.lastName}`.trim() || who,
    clientCompany: lead.companyName,
    clientEmail: lead.email, clientPhone: lead.phone,
    clientAddress: [lead.streetAddress, [lead.postalCode, lead.city].filter(Boolean).join(" ")].filter(Boolean).join("\n") || null,
    siteAddress: lead.streetAddress, sitePostalCode: lead.postalCode, siteCity: lead.city,
    vatRate, discountPct: 0,
    totalHtCents: totals.totalHtCents, totalVatCents: totals.totalVatCents, totalTtcCents: totals.totalTtcCents,
    validUntil: new Date(Date.now() + defaultValidityDays() * 86_400_000),
    conditions: DEFAULT_CONDITIONS,
    leadId, dealId: deal?.id ?? null, ownerId: lead.ownerId ?? actorId,
  }, lines);
  await prisma.activity.create({ data: { type: "SYSTEM", title: `Devis ${quote.number} créé (brouillon)`, leadId, dealId: quote.dealId, userId: actorId, metadata: { quoteId: quote.id } } });
  return quote;
}

/** Applique une modification à un brouillon et recalcule les totaux. */
export async function updateDraft(quote: Quote, input: QuoteInput) {
  const { lines, validUntil, ...fields } = input;
  const current = lines ? linesWithTotals(lines) : await prisma.quoteLine.findMany({ where: { quoteId: quote.id }, orderBy: { position: "asc" } });
  const vatRate = fields.vatRate ?? quote.vatRate;
  const discountPct = fields.discountPct ?? quote.discountPct;
  const totals = computeTotals(current, discountPct, vatRate);
  return prisma.$transaction(async (tx) => {
    if (lines) {
      await tx.quoteLine.deleteMany({ where: { quoteId: quote.id } });
      await tx.quoteLine.createMany({ data: (current as ReturnType<typeof linesWithTotals>).map((l) => ({ ...l, quoteId: quote.id })) });
    }
    return tx.quote.update({
      where: { id: quote.id },
      data: {
        ...fields,
        ...(validUntil ? { validUntil: new Date(validUntil) } : {}),
        totalHtCents: totals.totalHtCents, totalVatCents: totals.totalVatCents, totalTtcCents: totals.totalTtcCents,
      },
      include: { lines: { orderBy: { position: "asc" } } },
    });
  });
}

/** Contrôles avant d'envoyer un devis au client. Renvoie la liste des problèmes (vide = prêt). */
export async function sendBlockers(quoteId: string) {
  const q = await prisma.quote.findUnique({ where: { id: quoteId }, include: { lines: true } });
  if (!q) return ["Devis introuvable"];
  const problems: string[] = [];
  const company = companyIdentity();
  if (!company.complete) problems.push(`Mentions légales manquantes : ${company.missing.join(", ")}`);
  if (!/^https:\/\//.test(process.env.NEXTAUTH_URL ?? "")) problems.push("NEXTAUTH_URL (adresse publique https du CRM) non réglée : le lien d'acceptation du client serait cassé");
  if (!q.lines.length) problems.push("Aucune ligne");
  if (q.lines.some((l) => l.unitPriceCents <= 0)) problems.push("Une ligne n'a pas de prix");
  if (q.totalHtCents <= 0) problems.push("Total à zéro");
  if (company.vatFranchise && q.vatRate !== 0) problems.push("Entreprise en franchise de TVA : le taux doit être 0 %");
  if (!company.vatFranchise && q.vatRate === 0) problems.push("TVA à 0 % alors que l'entreprise n'est pas déclarée en franchise");
  return problems;
}

/** Effets de l'envoi : pipeline « Devis envoyé », chronologie, relance planifiée. */
export async function afterSent(quote: Quote, actorId: string, how: string) {
  if (quote.dealId) {
    await prisma.deal.update({ where: { id: quote.dealId }, data: { quoteNumber: quote.number, quoteSentAt: quote.sentAt ?? new Date(), value: Math.round(quote.totalHtCents / 100) } }).catch(() => {});
  }
  if (quote.leadId) {
    if (await isAutomationOn("quote.sent_pipeline")) {
      await advanceDealForLead(quote.leadId, "PROPOSAL", actorId, { value: Math.round(quote.totalHtCents / 100) });
      await recordAutomation("quote.sent_pipeline", `Devis ${quote.number} : opportunité « Devis envoyé »`, `/leads/${quote.leadId}`);
    }
    if (!quote.dealId) {
      const deal = await prisma.deal.findFirst({ where: { leadId: quote.leadId, stage: { notIn: ["LOST"] } }, orderBy: { updatedAt: "desc" } });
      if (deal) {
        await prisma.deal.update({ where: { id: deal.id }, data: { quoteNumber: quote.number, quoteSentAt: quote.sentAt ?? new Date() } });
        await prisma.quote.update({ where: { id: quote.id }, data: { dealId: deal.id } });
      }
    }
    await prisma.activity.create({ data: { type: "EMAIL", title: `Devis ${quote.number} envoyé (${how})`, description: quote.title, leadId: quote.leadId, dealId: quote.dealId, userId: actorId, metadata: { quoteId: quote.id } } });
    if (await isAutomationOn("quote.sent_followup_task")) {
      await prisma.task.create({
        data: { title: `Relancer le devis ${quote.number}`, description: quote.title, priority: "MEDIUM", dueAt: new Date(Date.now() + 5 * 86_400_000), leadId: quote.leadId, dealId: quote.dealId, ownerId: quote.ownerId ?? actorId, creatorId: actorId },
      });
      await recordAutomation("quote.sent_followup_task", `Relance du devis ${quote.number} prévue dans 5 jours`, "/tasks");
    }
  }
}

/**
 * Acceptation (en ligne par le client, ou notée par l'équipe) : le devis est signé,
 * l'opportunité passe à « Signé » et le chantier est créé « à planifier ».
 */
export async function acceptQuote(quote: Quote, by: { name: string; ip?: string | null; actorId?: string | null; channel: string }) {
  const updated = await prisma.quote.update({
    where: { id: quote.id },
    data: { status: "ACCEPTED", acceptedAt: new Date(), acceptedName: by.name.slice(0, 200), acceptedIp: by.ip ?? null },
  });
  // Les autres versions encore ouvertes du même dossier sont annulées.
  if (quote.leadId) {
    await prisma.quote.updateMany({ where: { leadId: quote.leadId, id: { not: quote.id }, status: { in: ["DRAFT", "SENT"] }, OR: [{ dealId: quote.dealId }, { dealId: null }] }, data: { status: "CANCELED" } });
  }
  let intervention: Awaited<ReturnType<typeof createInterventionFromQuote>> | null = null;
  if (await isAutomationOn("quote.accept_intervention")) {
    intervention = await createInterventionFromQuote(updated, by.actorId ?? quote.ownerId ?? null);
    await recordAutomation("quote.accept_intervention", `Chantier créé depuis le devis ${quote.number}`, `/interventions/${intervention.id}`);
  } else if (quote.leadId) {
    await advanceDealForLead(quote.leadId, "WON", by.actorId ?? null, { value: Math.round(quote.totalHtCents / 100) });
  }
  if (quote.leadId) {
    await prisma.activity.create({ data: { type: "SYSTEM", title: `Devis ${quote.number} accepté (${by.channel})`, description: `Bon pour accord : ${by.name}`, leadId: quote.leadId, dealId: quote.dealId, userId: by.actorId ?? null, metadata: { quoteId: quote.id } } });
    if (await isAutomationOn("quote.accept_plan_task")) {
      await prisma.task.create({
        data: { title: `Planifier le chantier — devis ${quote.number}`, description: quote.title, priority: "HIGH", dueAt: new Date(Date.now() + 86_400_000), leadId: quote.leadId, dealId: quote.dealId, ownerId: quote.ownerId ?? by.actorId ?? null, creatorId: by.actorId ?? null },
      });
      await recordAutomation("quote.accept_plan_task", `Tâche « Planifier le chantier » (devis ${quote.number})`, "/tasks");
    }
  }
  return { quote: updated, intervention };
}

/** Crée le chantier « à planifier » d'un devis accepté (une seule fois). */
export async function createInterventionFromQuote(quote: Quote, actorId: string | null) {
  const existing = await prisma.intervention.findUnique({ where: { quoteId: quote.id } });
  if (existing) return existing;
  const lines = await prisma.quoteLine.findMany({ where: { quoteId: quote.id }, orderBy: { position: "asc" } });
  const surface = lines.find((l) => l.unit === "m²")?.quantity;
  const i = await prisma.intervention.create({
    data: {
      title: quote.title,
      status: "TO_SCHEDULE",
      services: lines.map((l) => l.label).slice(0, 10),
      surfaceM2: surface ? Math.round(surface) : null,
      address: quote.siteAddress, postalCode: quote.sitePostalCode, city: quote.siteCity,
      amountHt: Math.round(quote.totalHtCents / 100),
      vatRate: quote.vatRate,
      notes: `Créé depuis le devis ${quote.number}.`,
      leadId: quote.leadId, dealId: quote.dealId, quoteId: quote.id,
    },
  });
  if (actorId) await onInterventionCreated(i, actorId);
  else if (quote.leadId) await advanceDealForLead(quote.leadId, "WON", null, { value: Math.round(quote.totalHtCents / 100) });
  return i;
}

/** Nouvelle version d'un devis envoyé ou refusé : copie en brouillon, l'ancien est annulé. */
export async function duplicateQuote(quote: Quote, actorId: string) {
  const lines = await prisma.quoteLine.findMany({ where: { quoteId: quote.id }, orderBy: { position: "asc" } });
  const copy = await insertQuote({
    title: quote.title, clientName: quote.clientName, clientCompany: quote.clientCompany, clientEmail: quote.clientEmail, clientPhone: quote.clientPhone,
    clientAddress: quote.clientAddress, siteAddress: quote.siteAddress, sitePostalCode: quote.sitePostalCode, siteCity: quote.siteCity,
    vatRate: quote.vatRate, discountPct: quote.discountPct,
    totalHtCents: quote.totalHtCents, totalVatCents: quote.totalVatCents, totalTtcCents: quote.totalTtcCents,
    validUntil: new Date(Date.now() + defaultValidityDays() * 86_400_000),
    conditions: quote.conditions, internalNote: quote.internalNote,
    previousId: quote.id, leadId: quote.leadId, dealId: quote.dealId, ownerId: quote.ownerId ?? actorId,
  }, lines.map(({ position, label, description, quantity, unit, unitPriceCents, discountPct, totalHtCents }) => ({ position, label, description, quantity, unit, unitPriceCents, discountPct, totalHtCents })));
  if (quote.status === "SENT") await prisma.quote.update({ where: { id: quote.id }, data: { status: "CANCELED" } });
  if (quote.leadId) await prisma.activity.create({ data: { type: "SYSTEM", title: `Devis ${copy.number} : nouvelle version de ${quote.number}`, leadId: quote.leadId, dealId: quote.dealId, userId: actorId, metadata: { quoteId: copy.id } } });
  return copy;
}

/** Adresse publique du devis pour le client (page d'acceptation). */
export function publicQuoteUrl(token: string) {
  const base = (process.env.NEXTAUTH_URL || "").replace(/\/+$/, "");
  return `${base}/devis/${token}`;
}
