import { prisma } from "@/lib/db";
import { sendFromAccount } from "@/lib/outreach-providers";
import { readMailbox } from "@/lib/mailbox";
import { companyIdentity, publicQuoteUrl } from "@/lib/quotes";
import { quotePdf } from "@/lib/quote-pdf";
import { euros } from "@/lib/quote-math";
import { recordOutgoingMail } from "@/lib/mail-record";
import type { Quote, QuoteLine } from "@prisma/client";

/**
 * Boîte d'envoi d'un devis : celle de l'utilisateur (relation client de préférence), sinon
 * une boîte « équipe » partagée. Jamais une boîte de prospection à froid si une autre existe.
 */
export async function pickSendingAccount(userId: string) {
  // Devis = courrier client : d'abord la boîte d'équipe partagée (contact@), puis une boîte d'équipe de
  // l'utilisateur, puis ses autres boîtes. Jamais la boîte personnelle d'un autre utilisateur.
  const accounts = await prisma.outreachAccount.findMany({
    where: { channel: "EMAIL", active: true, provider: "smtp", OR: [{ ownerId: userId }, { kind: "TEAM", shared: true }] },
    orderBy: { createdAt: "asc" },
  });
  const score = (a: (typeof accounts)[number]) => (a.kind === "TEAM" && a.shared ? 8 : 0) + (a.ownerId === userId ? 4 : 0) + (a.kind === "TEAM" ? 2 : 0) + (a.isDefault ? 1 : 0);
  return accounts.sort((a, b) => score(b) - score(a))[0] ?? null;
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const dateFr = (d: Date) => d.toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Paris" });

/** Envoie le devis au client : PDF joint et lien d'acceptation en ligne. */
export async function emailQuote(quote: Quote & { lines: QuoteLine[] }, userId: string, message?: string | null) {
  if (!quote.clientEmail) return { ok: false as const, error: "Le client n'a pas d'adresse e-mail sur le devis" };
  const account = await pickSendingAccount(userId);
  if (!account) return { ok: false as const, error: "Aucune boîte mail connectée au CRM (Boîtes mail). Vous pouvez aussi télécharger le PDF et marquer le devis comme envoyé." };
  const company = companyIdentity();
  const link = publicQuoteUrl(quote.publicToken);
  const signature = readMailbox(account).signature?.trim();
  const intro = message?.trim() || `Bonjour,\n\nVeuillez trouver ci-joint notre devis ${quote.number} pour : ${quote.title}.`;
  const text = [
    intro,
    `Montant : ${euros(quote.totalHtCents)} HT, soit ${euros(quote.totalTtcCents)} TTC. Devis valable jusqu'au ${dateFr(quote.validUntil)}.`,
    `Pour le consulter et l'accepter en ligne : ${link}`,
    "Nous restons à votre disposition pour toute question.",
    signature || `${company.tradeName}\n${company.email}${company.phone ? `\n${company.phone}` : ""}`,
  ].join("\n\n");
  const logoUrl = link.replace(/\/devis\/[^/]+$/, "/brand/logo-drone-eclat.png");
  const html = `<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.55;color:#0a1f37;max-width:560px">
<p style="margin:0 0 20px"><img src="${esc(logoUrl)}" alt="${esc(company.tradeName)}" width="56" height="56" style="display:block"/></p>
${esc(intro).replace(/\n/g, "<br/>")}
<p>Montant : <strong>${euros(quote.totalHtCents)} HT</strong>, soit ${euros(quote.totalTtcCents)} TTC.<br/>Devis valable jusqu'au ${dateFr(quote.validUntil)}.</p>
<p style="margin:24px 0"><a href="${esc(link)}" style="background:#0071c2;color:#fff;text-decoration:none;padding:12px 20px;border-radius:8px;font-weight:bold;display:inline-block">Consulter et accepter le devis</a></p>
<p>Le devis est aussi joint à ce message au format PDF. Nous restons à votre disposition pour toute question.</p>
<p style="color:#52657a">${esc(signature || `${company.tradeName}\n${company.email}${company.phone ? `\n${company.phone}` : ""}`).replace(/\n/g, "<br/>")}</p>
</div>`;
  const pdf = await quotePdf(quote);
  const sent = await sendFromAccount(account, {
    to: quote.clientEmail,
    subject: `Votre devis ${quote.number} — ${company.tradeName}`,
    text,
    html,
    attachments: [{ filename: `Devis-${quote.number}.pdf`, content: pdf, contentType: "application/pdf" }],
  });
  if (!sent.ok) return { ok: false as const, error: sent.error ?? "Envoi impossible" };
  await recordOutgoingMail({
    account, ownerId: userId, leadId: quote.leadId, to: quote.clientEmail, subject: `Votre devis ${quote.number} — ${company.tradeName}`,
    text, messageId: sent.messageId, origin: "QUOTE",
  }).catch((e) => console.error("[quote-email] historique", e instanceof Error ? e.message : e));
  return { ok: true as const, from: readMailbox(account).fromAddress, messageId: sent.messageId };
}
