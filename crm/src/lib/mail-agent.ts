import { prisma } from "@/lib/db";
import { aiConfigured, aiFastModel, claudeJson } from "@/lib/ai";
import { guidanceBlock } from "@/lib/guidance";
import { businessContext } from "@/lib/business";

/**
 * Client-mail agent: reads an inbound email with the whole CRM context of the
 * sender (lead, bien à traiter, calls, devis, chantiers, thread) and prepares the follow-up — a draft
 * reply plus a suggested action. Nothing is sent automatically: the human
 * reviews the draft in the inbox and clicks send.
 */

const SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["summary", "action", "reply"],
  properties: {
    summary: { type: "string", description: "Une phrase : ce que demande le client" },
    action: { type: "string", enum: ["REPLY", "RDV", "PROPOSAL", "INFO"], description: "REPLY simple réponse, RDV proposer un rendez-vous, PROPOSAL envoyer un devis, INFO juste archiver" },
    reply: { type: "string", description: "Réponse complète prête à envoyer, ton pro et chaleureux, en français" },
  },
} as const;

const SYSTEM = `Tu es l'assistant commercial de Drone Éclat (nettoyage de toitures, façades et bardages par drone).
Tu rédiges des réponses aux emails clients au nom de l'équipe. Règles :
- vouvoiement, ton professionnel et chaleureux, phrases courtes ;
- réponds précisément à la demande en t'appuyant sur le contexte CRM (bien à traiter, appels, devis, chantier) ;
- s'il manque des éléments pour chiffrer (adresse, surface, photos du toit ou de la façade), demande-les simplement ;
- si le client évoque une visite ou un rendez-vous → propose 2 créneaux génériques (« mardi matin ou jeudi après-midi ») et action=RDV ;
- s'il demande un prix ou un devis → annonce qu'on prépare le devis (jamais de prix inventé), action=PROPOSAL ;
- signature : « L'équipe Drone Éclat » ;
- texte brut, pas de markdown, pas de pièce jointe inventée.

${businessContext()}`;

export async function draftReplyForMessage(messageId: string, guidance?: string) {
  if (!aiConfigured()) throw new Error("ANTHROPIC_API_KEY manquante");
  const msg = await prisma.inboxMessage.findUniqueOrThrow({
    where: { id: messageId },
    include: {
      lead: {
        select: {
          id: true, firstName: true, lastName: true, companyName: true, jobTitle: true, status: true,
          company: { select: { name: true, industry: true } },
          calls: { orderBy: { createdAt: "desc" }, take: 3, select: { outcome: true, summary: true, notes: true, createdAt: true } },
          building: true, services: true, surfaceM2: true, city: true, postalCode: true, photosUrl: true,
          deals: { orderBy: { updatedAt: "desc" }, take: 1, select: { title: true, stage: true, value: true, quoteNumber: true } },
          interventions: { orderBy: { createdAt: "desc" }, take: 1, select: { title: true, status: true, scheduledAt: true } },
        },
      },
      account: { select: { name: true } },
    },
  });

  // Thread: last exchanges with this address on the same mailbox
  const thread = await prisma.inboxMessage.findMany({
    where: { accountId: msg.accountId, OR: [{ fromEmail: msg.fromEmail }, { toEmail: msg.fromEmail }] },
    orderBy: { receivedAt: "asc" },
    take: 12,
    select: { direction: true, subject: true, text: true, snippet: true, receivedAt: true },
  });
  const threadText = thread
    .map((t) => `[${t.direction === "IN" ? "Client" : "Nous"} — ${t.receivedAt.toISOString().slice(0, 10)}] ${t.subject}\n${(t.text ?? t.snippet ?? "").slice(0, 8000)}`)
    .join("\n\n");

  const lead = msg.lead;
  const context = lead
    ? `## Fiche CRM du client\n${lead.firstName} ${lead.lastName}${lead.jobTitle ? ` (${lead.jobTitle})` : ""} — ${lead.company?.name || lead.companyName || "?"} — statut ${lead.status}\n` +
      (lead.calls.length ? `Derniers appels : ${lead.calls.map((c) => `${c.createdAt.toISOString().slice(0, 10)} ${c.outcome}${c.summary ? ` — ${c.summary}` : ""}`).join(" ; ")}\n` : "") +
      (lead.services.length || lead.building ? `Bien : ${[lead.building, lead.services.join(", "), lead.surfaceM2 && `${lead.surfaceM2} m²`, [lead.postalCode, lead.city].filter(Boolean).join(" ")].filter(Boolean).join(" · ")}${lead.photosUrl ? " (photos reçues)" : " (pas encore de photos)"}\n` : "") +
      (lead.deals.length ? `Devis : ${lead.deals[0].title} — ${lead.deals[0].stage}${lead.deals[0].value ? ` — ${lead.deals[0].value} € HT` : ""}\n` : "") +
      (lead.interventions.length ? `Chantier : ${lead.interventions[0].title} — ${lead.interventions[0].status}${lead.interventions[0].scheduledAt ? ` — prévu le ${lead.interventions[0].scheduledAt.toISOString().slice(0, 10)}` : ""}\n` : "")
    : "Aucune fiche CRM liée à cet expéditeur.";

  const result = await claudeJson<{ summary: string; action: "REPLY" | "RDV" | "PROPOSAL" | "INFO"; reply: string }>({
    system: [{ type: "text", text: SYSTEM }],
    user: [{ type: "text", text: `${context}\n\n## Fil d'emails\n${threadText.slice(0, 80_000)}\n\nRédige la réponse au dernier email du client.${guidanceBlock(guidance)}` }],
    schema: SCHEMA as unknown as Record<string, unknown>,
    maxTokens: 8000,
    model: aiFastModel(),
  });

  await prisma.inboxMessage.update({
    where: { id: msg.id },
    data: { draft: result.data.reply, draftAction: result.data.action, draftedAt: new Date() },
  });
  return result.data;
}

/** Drafts replies for recent inbound emails on TEAM mailboxes that don't have one yet. */
export async function analyzeTeamInbox(ownerId: string, days = 7, guidance?: string) {
  if (!aiConfigured()) throw new Error("ANTHROPIC_API_KEY manquante");
  const since = new Date(Date.now() - Math.min(Math.max(days, 1), 60) * 86400_000);
  const messages = await prisma.inboxMessage.findMany({
    where: { ownerId, direction: "IN", isWarmup: false, isAutomated: false, draft: null, receivedAt: { gte: since }, account: { kind: "TEAM" } },
    orderBy: { receivedAt: "desc" },
    take: 12,
    select: { id: true },
  });
  const results: { id: string; ok: boolean; action?: string }[] = [];
  for (const m of messages) {
    try {
      const r = await draftReplyForMessage(m.id, guidance);
      results.push({ id: m.id, ok: true, action: r.action });
    } catch {
      results.push({ id: m.id, ok: false });
    }
  }
  return { drafted: results.filter((r) => r.ok).length, failed: results.filter((r) => !r.ok).length, total: messages.length };
}
