import { prisma } from "@/lib/db";
import { aiConfigured, aiFastModel, claudeJson } from "@/lib/ai";
import { prospectContext } from "@/lib/prospect-context";
import { businessContext } from "@/lib/business";
import { readMailbox } from "@/lib/mailbox";
import { sendFromAccount } from "@/lib/outreach-providers";
import { guidanceBlock } from "@/lib/guidance";

/**
 * Per-lead scheduled follow-up emails. The user chooses the moment, Claude
 * drafts the email from the full prospect context, the user reviews/edits it,
 * then the scheduler sends it at the chosen time. Nothing sends by itself.
 */

async function senderAccounts(userId: string) {
  return prisma.outreachAccount.findMany({
    where: { ownerId: userId, channel: "EMAIL", active: true },
    orderBy: [{ kind: "desc" }, { isDefault: "desc" }, { createdAt: "asc" }],
  });
}

const SYSTEM = `Tu es le commercial de Drone Éclat (nettoyage de toitures et façades par drone).
Tu rédiges un email de RELANCE pour un client ou prospect déjà connu. Ce n’est pas un premier contact : la relation existe.
- Reconstitue la chronologie avant d’écrire : demande reçue, photos, appels et notes, devis envoyé, visite, chantier prévu ou réalisé. Pars de la dernière étape réelle, jamais d’un scénario générique.
- La relance a UN but précis déduit du contexte : obtenir des photos, caler une visite, retour sur le devis envoyé, confirmer une date d’intervention, demander un avis après chantier, proposer l’entretien annuel. Une seule demande claire.
- Ne redemande jamais ce qui est déjà fourni ou acté. Ne promets ni prix non chiffré, ni date non convenue.
Ton : vouvoiement, chaleureux, bref (moins de 130 mots). Texte brut sans markdown. Pas de signature : ajoutée automatiquement. Objet court et spécifique.`;

export async function draftLeadFollowUp(opts: { leadId: string; userId: string; guidance?: string }) {
  if (!aiConfigured()) throw new Error("IA non configurée (ANTHROPIC_API_KEY manquante)");
  const [{ lead, text: context }, accounts] = await Promise.all([
    prospectContext(opts.leadId),
    senderAccounts(opts.userId),
  ]);
  if (!lead.email) throw new Error("Ce prospect n’a pas d’adresse email");

  const result = await claudeJson<{ subject: string; body: string }>({
    system: [
      { type: "text", text: `${SYSTEM}\n\n${businessContext()}` },
    ],
    user: [{ type: "text", text: `${context}\n\nRédige la relance la plus pertinente à ce stade du dossier.${guidanceBlock(opts.guidance)}` }],
    schema: { type: "object", additionalProperties: false, required: ["subject", "body"], properties: { subject: { type: "string" }, body: { type: "string" } } } as unknown as Record<string, unknown>,
    maxTokens: 4000,
    model: aiFastModel(),
  });

  // Reply in the existing thread when possible
  const lastIn = lead.inboxMessages.find((m) => m.direction === "IN");
  const threadAccount = lastIn && accounts.find((a) => a.id === lastIn.accountId);
  const subject = threadAccount && lastIn ? (/^re\s*:/i.test(lastIn.subject) ? lastIn.subject : `Re: ${lastIn.subject}`) : result.data.subject;
  return {
    to: lead.email,
    subject,
    body: result.data.body,
    replyToMessageId: threadAccount ? lastIn!.id : null,
    accountId: threadAccount?.id ?? accounts[0]?.id ?? null,
    accounts: accounts.map((a) => ({ id: a.id, label: `${readMailbox(a).fromAddress}${a.kind === "TEAM" ? " (suivi)" : " (prospection)"}` })),
  };
}

/** Sends one prepared follow-up right now (used by "Envoyer maintenant" and the scheduler). */
async function deliver(fu: { id: string; ownerId: string; leadId: string; accountId: string; toEmail: string; subject: string; body: string }) {
  const account = await prisma.outreachAccount.findFirst({ where: { id: fu.accountId, ownerId: fu.ownerId, channel: "EMAIL" } });
  if (!account) throw new Error("Boîte d’envoi introuvable");
  const mailbox = readMailbox(account);
  const lastIn = await prisma.inboxMessage.findFirst({
    where: { leadId: fu.leadId, accountId: account.id, direction: "IN", messageId: { not: null } },
    orderBy: { receivedAt: "desc" }, select: { messageId: true },
  });
  const text = [fu.body.trim(), mailbox.signature.trim()].filter(Boolean).join("\n\n");
  const sent = await sendFromAccount(account, { to: fu.toEmail, subject: fu.subject, text, inReplyTo: lastIn?.messageId ?? undefined });
  if (!sent.ok) throw new Error(sent.error ?? "Envoi impossible");

  await prisma.inboxMessage.create({
    data: {
      accountId: account.id, ownerId: fu.ownerId, direction: "OUT", origin: "FOLLOW_UP",
      messageId: sent.messageId ?? null, inReplyTo: lastIn?.messageId ?? null,
      fromName: mailbox.fromName, fromEmail: mailbox.fromAddress.toLowerCase(), toEmail: fu.toEmail,
      subject: fu.subject, text: fu.body, snippet: fu.body.replace(/\s+/g, " ").slice(0, 200),
      receivedAt: new Date(), read: true, leadId: fu.leadId,
    },
  });
  await prisma.activity.create({
    data: {
      type: "EMAIL", title: "Relance programmée envoyée",
      description: `${fu.subject}\n\n${fu.body.slice(0, 1500)}\n\n— Accepté par le serveur SMTP pour ${sent.accepted?.join(", ") || fu.toEmail} (Message-ID ${sent.messageId ?? "?"}).`,
      leadId: fu.leadId, userId: fu.ownerId, metadata: { leadFollowUpId: fu.id },
    },
  });
  await prisma.lead.update({ where: { id: fu.leadId }, data: { lastContactAt: new Date() } }).catch(() => {});
  return sent;
}

/** Scheduler step: sends every due follow-up, one after the other. */
export async function sendDueFollowUps() {
  const due = await prisma.leadFollowUp.findMany({
    where: { status: "SCHEDULED", scheduledAt: { lte: new Date() } },
    orderBy: { scheduledAt: "asc" }, take: 30,
  });
  let sent = 0, failed = 0;
  for (const fu of due) {
    // Atomic claim: concurrent cycles must not send twice
    const claimed = await prisma.leadFollowUp.updateMany({ where: { id: fu.id, status: "SCHEDULED" }, data: { status: "SENDING" } });
    if (!claimed.count) continue;
    try {
      const result = await deliver(fu);
      await prisma.leadFollowUp.update({ where: { id: fu.id }, data: { status: "SENT", sentAt: new Date(), messageId: result.messageId ?? null, error: null } });
      sent++;
    } catch (e) {
      await prisma.leadFollowUp.update({ where: { id: fu.id }, data: { status: "FAILED", error: (e instanceof Error ? e.message : "Erreur").slice(0, 500) } });
      failed++;
    }
  }
  return { due: due.length, sent, failed };
}

/** "Envoyer maintenant" for a scheduled follow-up (or sending immediately). */
export async function sendFollowUpNow(id: string, ownerId: string) {
  const fu = await prisma.leadFollowUp.findFirst({ where: { id, ownerId } });
  if (!fu || fu.status === "SENT") throw new Error("Relance introuvable ou déjà envoyée");
  if (fu.status === "CANCELLED") throw new Error("Cette relance a été annulée");
  try {
    const result = await deliver(fu);
    await prisma.leadFollowUp.update({ where: { id: fu.id }, data: { status: "SENT", sentAt: new Date(), messageId: result.messageId ?? null, error: null } });
    return { ok: true, savedToSent: result.savedToSent, sentCopyError: result.sentCopyError };
  } catch (e) {
    await prisma.leadFollowUp.update({ where: { id: fu.id }, data: { status: "FAILED", error: (e instanceof Error ? e.message : "Erreur").slice(0, 500) } }).catch(() => {});
    throw e;
  }
}
