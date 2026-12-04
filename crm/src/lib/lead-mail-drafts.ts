import { prisma } from "@/lib/db";
import { aiConfigured, aiFastModel, claudeJson } from "@/lib/ai";
import { businessContext } from "@/lib/business";
import { guidanceBlock } from "@/lib/guidance";
import { prospectContext } from "@/lib/prospect-context";
import { surfaceEstimate } from "@/lib/deal-value";
import { companyIdentity, publicQuoteUrl } from "@/lib/quotes";
import { readMailbox } from "@/lib/mailbox";
import { draftReplyForMessage } from "@/lib/mail-agent";
import { buildProposalEmail } from "@/lib/proposal-email-core";
import { replySubject } from "@/lib/mail-history-core";
import { sendableAccounts } from "@/lib/mail-history";

/**
 * Brouillons de mails depuis la fiche prospect : réponse à la dernière demande et proposition
 * commerciale. Rien ne part sans relecture : l'utilisateur modifie puis clique « Envoyer ».
 * Sans clé Anthropic, les brouillons sont faits à partir de modèles (aucune IA requise).
 */

export type LeadMailDraft = {
  to: string;
  subject: string;
  body: string;
  replyToId: string | null;
  accountId: string | null;
  accounts: { id: string; label: string }[];
  ai: boolean;
  note?: string;
};

async function base(leadId: string, userId: string) {
  const lead = await prisma.lead.findUniqueOrThrow({
    where: { id: leadId },
    select: {
      id: true, email: true, firstName: true, lastName: true, title: true, clientType: true, building: true, services: true,
      surfaceM2: true, material: true, city: true, streetAddress: true, photosUrl: true,
      quotes: { where: { status: { in: ["DRAFT", "SENT", "ACCEPTED"] } }, orderBy: { createdAt: "desc" }, take: 1 },
    },
  });
  if (!lead.email) throw new Error("Ce prospect n'a pas d'adresse e-mail : ajoutez-la dans « Coordonnées ».");
  const accounts = await sendableAccounts(userId);
  const lastIn = await prisma.inboxMessage.findFirst({
    where: { leadId, direction: "IN", isWarmup: false, isAutomated: false },
    orderBy: { receivedAt: "desc" },
    select: { id: true, subject: true, accountId: true },
  });
  const threadAccount = lastIn ? accounts.find((a) => a.id === lastIn.accountId) : null;
  return {
    lead,
    lastIn,
    accounts: accounts.map((a) => ({ id: a.id, label: `${readMailbox(a).fromAddress}${a.shared ? " (boîte partagée)" : ""}` })),
    accountId: threadAccount?.id ?? accounts[0]?.id ?? null,
  };
}

const PROPOSAL_SYSTEM = `Tu es le commercial de Drone Éclat. On te donne un mail de proposition commerciale déjà rédigé à partir de la fiche, et le dossier complet du client.
Réécris-le pour qu'il colle à ce client précis (ce qu'il a dit au téléphone ou en rendez-vous, ses contraintes, son vocabulaire), en gardant :
- exactement les mêmes montants, numéro de devis, lien et dates (n'en ajoute aucun autre, n'arrondis rien) ;
- la même structure : besoin, ce que comprend l'intervention, tarif (ou ce qui manque pour chiffrer), prochaine étape ;
- vouvoiement, ton chaleureux et direct, 200 mots maximum, texte brut sans markdown, pas de signature (ajoutée automatiquement).
Si le mail ne contient aucun montant, n'en invente pas.`;

export async function draftProposal(leadId: string, userId: string, opts: { useAi?: boolean; guidance?: string } = {}): Promise<LeadMailDraft> {
  const { lead, lastIn, accounts, accountId } = await base(leadId, userId);
  const company = companyIdentity();
  const quote = lead.quotes[0];
  const estimate = surfaceEstimate({ services: lead.services, surfaceM2: lead.surfaceM2 });
  const built = buildProposalEmail({
    firstName: lead.firstName, lastName: lead.lastName, civility: lead.title, clientType: lead.clientType,
    building: lead.building, services: lead.services, surfaceM2: lead.surfaceM2, material: lead.material,
    city: lead.city, streetAddress: lead.streetAddress, photosReceived: Boolean(lead.photosUrl),
    quote: quote ? { number: quote.number, title: quote.title, totalHtCents: quote.totalHtCents, totalTtcCents: quote.totalTtcCents, status: quote.status, validUntil: quote.validUntil, link: quote.status === "DRAFT" ? null : publicQuoteUrl(quote.publicToken) } : null,
    estimateEuros: estimate.priced ? estimate.value : null,
    tradeName: company.tradeName, phone: company.phone || null,
  });
  let body = built.body;
  let ai = false;
  if ((opts.useAi || opts.guidance) && aiConfigured()) {
    const { text: context } = await prospectContext(leadId);
    const result = await claudeJson<{ body: string }>({
      system: [{ type: "text", text: `${PROPOSAL_SYSTEM}\n\n${businessContext()}` }],
      user: [{ type: "text", text: `${context}\n\n## Mail de proposition à personnaliser\n${built.body}${guidanceBlock(opts.guidance)}` }],
      schema: { type: "object", additionalProperties: false, required: ["body"], properties: { body: { type: "string" } } } as unknown as Record<string, unknown>,
      maxTokens: 3000,
      model: aiFastModel(),
    });
    body = result.data.body.trim() || body;
    ai = true;
  }
  const note =
    built.priced === "QUOTE" && quote?.status === "DRAFT" ? `Le devis ${quote.number} est encore un brouillon : le montant est cité mais le lien d'acceptation n'est joint qu'une fois le devis envoyé.`
    : built.priced === "NONE" ? "Aucun montant : pas de devis sur la fiche et grille de prix non réglée (ou surface inconnue). Le mail demande ce qui manque pour chiffrer."
    : built.priced === "ESTIMATE" ? "Montant indicatif calculé avec la grille de prix du CRM. Vérifiez-le avant d'envoyer."
    : undefined;
  return {
    to: lead.email!,
    subject: lastIn && accountId === lastIn.accountId ? replySubject(lastIn.subject) : built.subject,
    body, replyToId: lastIn && accountId === lastIn.accountId ? lastIn.id : null,
    accountId, accounts, ai, note,
  };
}

export async function draftReply(leadId: string, userId: string, opts: { messageId?: string | null; guidance?: string } = {}): Promise<LeadMailDraft> {
  const { lead, lastIn, accounts, accountId } = await base(leadId, userId);
  const target = opts.messageId
    ? await prisma.inboxMessage.findFirst({ where: { id: opts.messageId, leadId }, select: { id: true, subject: true, accountId: true } })
    : lastIn;
  if (!target) {
    return { to: lead.email!, subject: "", body: `Bonjour ${lead.firstName || ""},`.trim() + "\n\n", replyToId: null, accountId, accounts, ai: false, note: "Aucun mail reçu de ce prospect : c'est un nouveau mail." };
  }
  const account = accounts.find((a) => a.id === target.accountId)?.id ?? accountId;
  if (aiConfigured()) {
    const r = await draftReplyForMessage(target.id, opts.guidance);
    return { to: lead.email!, subject: replySubject(target.subject), body: r.reply, replyToId: target.id, accountId: account, accounts, ai: true, note: r.summary };
  }
  const hello = lead.title && lead.lastName ? `Bonjour ${lead.title} ${lead.lastName},` : `Bonjour ${lead.firstName || ""},`.replace(" ,", ",");
  return {
    to: lead.email!, subject: replySubject(target.subject),
    body: `${hello}\n\nMerci pour votre message.\n\n\n\nBien cordialement,`,
    replyToId: target.id, accountId: account, accounts, ai: false,
  };
}
