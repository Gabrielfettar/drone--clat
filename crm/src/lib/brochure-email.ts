import { readFile } from "node:fs/promises";
import path from "node:path";
import { prisma } from "@/lib/db";
import { sendFromAccount } from "@/lib/outreach-providers";
import { readMailbox } from "@/lib/mailbox";
import { pickSendingAccount } from "@/lib/quote-email";
import { companyIdentity } from "@/lib/quotes";
import { recordOutgoingMail } from "@/lib/mail-record";

/**
 * Brochure demandée sur le site : envoyée tout de suite depuis la boîte mail intégrée au CRM
 * (boîte d'équipe partagée de préférence, ex. contact@), PDF en pièce jointe.
 * Le PDF est public/brochure/drone-eclat-brochure.pdf (copie de celui du site, régénéré par
 * scripts/build-brochure.mjs à la racine du dépôt).
 */
const PDF = path.join(process.cwd(), "public", "brochure", "drone-eclat-brochure.pdf");
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

let pdfCache: Buffer | null = null;

export type BrochureResult = { sent: boolean; from?: string; error?: string };

export async function sendBrochureEmail(to: string, firstName: string | undefined, ownerId: string | null): Promise<BrochureResult> {
  const owner = ownerId ?? (await prisma.user.findFirst({ where: { role: "SUPER_ADMIN" }, select: { id: true } }))?.id;
  if (!owner) return { sent: false, error: "Aucun utilisateur pour choisir la boîte d'envoi" };
  const account = await pickSendingAccount(owner);
  if (!account) return { sent: false, error: "Aucune boîte mail connectée au CRM" };
  try { pdfCache ??= await readFile(PDF); } catch { return { sent: false, error: "Brochure PDF introuvable sur le serveur du CRM" }; }
  const company = companyIdentity();
  const signature = readMailbox(account).signature?.trim() || `${company.tradeName}${company.email ? `\n${company.email}` : ""}${company.phone ? `\n${company.phone}` : ""}`;
  const hello = firstName ? `Bonjour ${firstName},` : "Bonjour,";
  const text = [
    hello,
    `Merci de votre intérêt pour ${company.tradeName}. Vous trouverez notre brochure en pièce jointe : la méthode, ce que nous nettoyons, le déroulé d'un chantier et notre zone d'intervention.`,
    "Pour votre toit : répondez simplement à cet e-mail avec trois photos de votre toiture et votre adresse. Nous vous faisons une étude gratuite, sans déplacement et sans engagement.",
    signature,
  ].join("\n\n");
  const html = `<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.6;color:#0a1f37;max-width:560px">
<p>${esc(hello)}</p>
<p>Merci de votre intérêt pour ${esc(company.tradeName)}. Vous trouverez notre <strong>brochure en pièce jointe</strong> : la méthode, ce que nous nettoyons, le déroulé d'un chantier et notre zone d'intervention.</p>
<p style="padding:14px 16px;border-radius:8px;background:#eef6fd"><strong>Et pour votre toit ?</strong> Répondez simplement à cet e-mail avec trois photos de votre toiture et votre adresse : étude gratuite, sans déplacement et sans engagement.</p>
<p style="color:#52657a">${esc(signature).replace(/\n/g, "<br/>")}</p>
</div>`;
  const r = await sendFromAccount(account, {
    to,
    subject: `Votre brochure ${company.tradeName}`,
    text,
    html,
    attachments: [{ filename: "drone-eclat-brochure.pdf", content: pdfCache, contentType: "application/pdf" }],
  });
  if (r.ok) {
    // Fiche pas encore créée à cet instant : le mail est rattaché à la synchro suivante (linkOrphanMessages)
    await recordOutgoingMail({ account, ownerId: owner, to, subject: `Votre brochure ${company.tradeName}`, text, messageId: r.messageId, origin: "BROCHURE" })
      .catch((e) => console.error("[brochure] historique", e instanceof Error ? e.message : e));
  }
  return r.ok ? { sent: true, from: readMailbox(account).fromAddress } : { sent: false, error: r.error ?? "Envoi impossible" };
}
