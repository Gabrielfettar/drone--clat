/**
 * Rapport d'intervention (PDF) et demande d'avis Google, après un chantier réalisé.
 * Envois toujours déclenchés par un clic dans le CRM (jamais automatiques) : le rapport
 * part par la boîte d'équipe, comme les devis. Le lien d'avis Google se règle dans
 * Réglages → Avis Google (lien « Demander des avis » de la fiche Google, une fois validée).
 */
import fs from "node:fs";
import path from "node:path";
import { PDFDocument, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import { prisma } from "@/lib/db";
import { readState, writeState } from "@/lib/integration-state";
import { companyIdentity } from "@/lib/quotes";
import { pickSendingAccount } from "@/lib/quote-email";
import { sendFromAccount } from "@/lib/outreach-providers";
import { readMailbox } from "@/lib/mailbox";
import type { Intervention, Lead, User } from "@prisma/client";

/* ------------------------------------------------------------ Réglages */

const REVIEW_ID = "review-settings";
export type ReviewSettings = { googleReviewUrl: string | null };

export async function reviewSettings(): Promise<ReviewSettings> {
  const s = await readState<ReviewSettings>(REVIEW_ID, { googleReviewUrl: null });
  return { googleReviewUrl: s.googleReviewUrl?.trim() || null };
}

/** Lien d'avis accepté : https, domaine Google (g.page, google.com, maps.app.goo.gl…). */
export function isReviewUrl(u: string) {
  try {
    const url = new URL(u);
    return url.protocol === "https:" && /(^|\.)(google\.[a-z.]+|g\.page|goo\.gl|maps\.app\.goo\.gl)$/i.test(url.hostname);
  } catch {
    return false;
  }
}

export async function saveReviewSettings(googleReviewUrl: string | null) {
  await writeState<ReviewSettings>(REVIEW_ID, { googleReviewUrl: googleReviewUrl?.trim() || null });
}

/* ---------------------------------------------------------------- Textes */

export type ReportIntervention = Intervention & { lead: Lead | null; pilot: Pick<User, "name"> | null; crew: Pick<User, "name">[] };

const dateFr = (d: Date) => d.toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Paris" });
const firstName = (l: Lead | null) => (l?.firstName && l.firstName !== "—" ? l.firstName : null);

export const AFTER_CARE = [
  "Les mousses et lichens traités brunissent puis se détachent progressivement avec les pluies : comptez quelques mois pour un résultat complet. C’est normal, le produit continue d’agir.",
  "Ne nettoyez pas la toiture au nettoyeur haute pression : cela abîme les tuiles et enlève la protection.",
  "Si une gouttière se bouche avec des débris de mousse, un simple nettoyage suffit.",
  "Nous vous recontacterons dans environ deux ans pour faire le point sur l’état de votre toiture.",
];

export function reviewMessage(l: Lead | null, url: string) {
  const who = firstName(l);
  return `Bonjour${who ? ` ${who}` : ""}, merci d’avoir fait confiance à Drone Éclat. Si vous êtes satisfait de l’intervention, votre avis Google nous aiderait beaucoup : ${url} Merci et à bientôt !`;
}

/* ------------------------------------------------------------------ PDF */

const INK = rgb(0.04, 0.12, 0.22), MUTED = rgb(0.32, 0.4, 0.48), LINE = rgb(0.86, 0.89, 0.92), BLUE = rgb(0, 0.44, 0.76);

function wrap(text: string, font: PDFFont, size: number, width: number) {
  const out: string[] = [];
  for (const para of text.split("\n")) {
    let line = "";
    for (const word of para.split(/\s+/)) {
      const test = line ? `${line} ${word}` : word;
      if (font.widthOfTextAtSize(test, size) <= width) line = test;
      else { if (line) out.push(line); line = word; }
    }
    out.push(line);
  }
  return out;
}

export async function interventionReportPdf(i: ReportIntervention, reviewUrl: string | null) {
  const company = companyIdentity();
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const dir = path.join(process.cwd(), "node_modules", "dejavu-fonts-ttf", "ttf");
  const f = await doc.embedFont(fs.readFileSync(path.join(dir, "DejaVuSans.ttf")), { subset: true });
  const fb = await doc.embedFont(fs.readFileSync(path.join(dir, "DejaVuSans-Bold.ttf")), { subset: true });
  doc.setTitle(`Rapport d'intervention n° ${i.number}`);
  doc.setAuthor(company.tradeName);

  const W = 595.28, H = 841.89, M = 48, CW = W - 2 * M;
  let page: PDFPage = doc.addPage([W, H]);
  let y = H - M;
  const text = (s: string, x: number, yy: number, o: { size?: number; font?: PDFFont; color?: ReturnType<typeof rgb> } = {}) =>
    page.drawText(s, { x, y: yy, size: o.size ?? 10, font: o.font ?? f, color: o.color ?? INK });
  const ensure = (h: number) => { if (y - h < M + 30) { page = doc.addPage([W, H]); y = H - M; } };
  const para = (s: string, o: { size?: number; font?: PDFFont; color?: ReturnType<typeof rgb>; indent?: number } = {}) => {
    const size = o.size ?? 10, x = M + (o.indent ?? 0);
    for (const l of wrap(s, o.font ?? f, size, CW - (o.indent ?? 0))) { ensure(size + 4); text(l, x, y, { ...o, size }); y -= size + 4; }
  };
  const section = (title: string) => {
    ensure(40); y -= 10;
    page.drawLine({ start: { x: M, y: y + 4 }, end: { x: W - M, y: y + 4 }, color: LINE, thickness: 1 });
    y -= 12; text(title.toUpperCase(), M, y, { font: fb, size: 8.5, color: BLUE }); y -= 16;
  };
  const row = (label: string, value: string | null | undefined) => {
    if (!value?.trim()) return;
    const lines = wrap(value, f, 10, CW - 150);
    ensure(lines.length * 14);
    text(label, M, y, { color: MUTED, size: 9.5 });
    for (const l of lines) { text(l, M + 150, y); y -= 14; }
  };

  // En-tête
  let logo: Uint8Array | null = null;
  try { logo = fs.readFileSync(path.join(process.cwd(), "public", "brand", "logo-drone-eclat.png")); } catch { /* sans logo */ }
  let nameX = M;
  if (logo) { const img = await doc.embedPng(logo); page.drawImage(img, { x: M - 4, y: y - 32, width: 46, height: 46 }); nameX = M + 50; }
  text(company.tradeName.toUpperCase(), nameX, y, { font: fb, size: 16 });
  text([company.email, company.phone].filter(Boolean).join(" · "), nameX, y - 15, { size: 9, color: MUTED });
  y -= 62;
  text("Rapport d’intervention", M, y, { font: fb, size: 20 });
  y -= 18;
  text(`Chantier n° ${i.number} · réalisé le ${dateFr(i.doneAt ?? i.scheduledAt ?? new Date())}`, M, y, { size: 10, color: MUTED });
  y -= 6;

  const lead = i.lead;
  const client = [lead?.title, lead?.firstName !== "—" ? lead?.firstName : null, lead?.lastName !== "—" ? lead?.lastName : null].filter(Boolean).join(" ");
  section("Client et lieu");
  row("Client", [lead?.companyName, client].filter(Boolean).join(" — ") || null);
  row("Adresse du chantier", [i.address, [i.postalCode, i.city].filter(Boolean).join(" ")].filter(Boolean).join(", "));

  section("Intervention");
  row("Prestations", i.services.length ? i.services.join(", ") : i.title);
  row("Surface traitée", i.surfaceM2 ? `${i.surfaceM2} m²` : null);
  row("Équipe", [i.pilot?.name, ...i.crew.map((c) => c.name)].filter(Boolean).join(", ") || null);
  row("Méthode", "Application par drone de pulvérisation, sans échafaudage ni nacelle.");
  row("Produits", i.products);
  row("Météo", i.weatherNote);

  if (i.fieldReport?.trim()) { section("Compte rendu de l’équipe"); para(i.fieldReport.trim()); }

  if (i.beforePhotosUrl || i.afterPhotosUrl) {
    section("Photos avant et après");
    row("Photos avant", i.beforePhotosUrl);
    row("Photos après", i.afterPhotosUrl);
  }

  section("Après le traitement");
  for (const c of AFTER_CARE) { para(`•  ${c}`, { indent: 0 }); y -= 2; }

  if (reviewUrl) {
    section("Votre avis compte");
    para("Si vous êtes satisfait de notre intervention, un avis sur Google nous aide énormément à faire connaître notre travail.");
    y -= 4; para(reviewUrl, { color: BLUE });
  }

  // Pied de page
  const pages = doc.getPages();
  pages.forEach((p, k) => p.drawText(`${company.tradeName} · ${company.website.replace(/^https?:\/\//, "")} · page ${k + 1}/${pages.length}`, { x: M, y: 24, size: 8, font: f, color: MUTED }));
  return Buffer.from(await doc.save());
}

/* ---------------------------------------------------------------- Envois */

export async function loadReportIntervention(id: string) {
  return prisma.intervention.findUnique({ where: { id }, include: { lead: true, pilot: { select: { name: true } }, crew: { select: { name: true } } } });
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function html(paragraphs: string[], button: { href: string; label: string } | null, signature: string) {
  return `<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.55;color:#0a1f37;max-width:560px">
${paragraphs.map((p) => `<p>${esc(p).replace(/\n/g, "<br/>")}</p>`).join("\n")}
${button ? `<p style="margin:24px 0"><a href="${esc(button.href)}" style="background:#0071c2;color:#fff;text-decoration:none;padding:12px 20px;border-radius:8px;font-weight:bold;display:inline-block">${esc(button.label)}</a></p>` : ""}
<p style="color:#52657a">${esc(signature).replace(/\n/g, "<br/>")}</p></div>`;
}

/** Envoie le rapport PDF au client (avec l'invitation à laisser un avis si le lien est réglé). */
export async function sendReport(id: string, userId: string) {
  const i = await loadReportIntervention(id);
  if (!i) return { ok: false as const, error: "Chantier introuvable" };
  const to = i.lead?.email;
  if (!to) return { ok: false as const, error: "Le client n'a pas d'adresse e-mail sur sa fiche." };
  const account = await pickSendingAccount(userId);
  if (!account) return { ok: false as const, error: "Aucune boîte mail connectée au CRM (Boîtes mail)." };
  const company = companyIdentity();
  const { googleReviewUrl } = await reviewSettings();
  const signature = readMailbox(account).signature?.trim() || `${company.tradeName}\n${company.email}${company.phone ? `\n${company.phone}` : ""}`;
  const who = firstName(i.lead);
  const paragraphs = [
    `Bonjour${who ? ` ${who}` : ""},`,
    `Merci de nous avoir confié votre toiture. Vous trouverez ci-joint le rapport de l’intervention du ${dateFr(i.doneAt ?? new Date())} : ce qui a été fait, les produits utilisés et les conseils pour les mois à venir.`,
    "Les mousses traitées vont brunir puis partir progressivement avec les pluies : c’est normal, le produit continue d’agir.",
    ...(googleReviewUrl ? ["Si vous êtes satisfait, un avis Google nous aiderait beaucoup :"] : ["Nous restons à votre disposition pour toute question."]),
  ];
  const pdf = await interventionReportPdf(i, googleReviewUrl);
  const sent = await sendFromAccount(account, {
    to,
    subject: `Rapport de votre intervention — ${company.tradeName}`,
    text: [...paragraphs, ...(googleReviewUrl ? [googleReviewUrl] : []), signature].join("\n\n"),
    html: html(paragraphs, googleReviewUrl ? { href: googleReviewUrl, label: "Laisser un avis Google" } : null, signature),
    attachments: [{ filename: `Rapport-intervention-${i.number}.pdf`, content: pdf, contentType: "application/pdf" }],
  });
  if (!sent.ok) return { ok: false as const, error: sent.error ?? "Envoi impossible" };
  await prisma.intervention.update({ where: { id }, data: { reportSentAt: new Date(), ...(googleReviewUrl ? { reviewRequestedAt: new Date() } : {}) } });
  if (i.leadId) await prisma.activity.create({ data: { type: "EMAIL", title: `Rapport d’intervention envoyé${googleReviewUrl ? " (avec demande d’avis)" : ""}`, leadId: i.leadId, userId, metadata: { interventionId: id, to } } }).catch(() => {});
  return { ok: true as const, to };
}

/** Envoie seulement la demande d'avis Google par e-mail. */
export async function sendReviewRequest(id: string, userId: string) {
  const i = await loadReportIntervention(id);
  if (!i) return { ok: false as const, error: "Chantier introuvable" };
  const { googleReviewUrl } = await reviewSettings();
  if (!googleReviewUrl) return { ok: false as const, error: "Lien d'avis Google non réglé (Réglages → Avis Google)." };
  const to = i.lead?.email;
  if (!to) return { ok: false as const, error: "Le client n'a pas d'adresse e-mail : utilisez le SMS." };
  const account = await pickSendingAccount(userId);
  if (!account) return { ok: false as const, error: "Aucune boîte mail connectée au CRM (Boîtes mail)." };
  const company = companyIdentity();
  const signature = readMailbox(account).signature?.trim() || `${company.tradeName}\n${company.email}`;
  const who = firstName(i.lead);
  const paragraphs = [
    `Bonjour${who ? ` ${who}` : ""},`,
    "Merci encore d’avoir fait appel à Drone Éclat pour votre toiture.",
    "Si vous êtes satisfait de l’intervention, pourriez-vous prendre une minute pour laisser un avis sur Google ? Cela aide beaucoup une jeune entreprise locale comme la nôtre.",
  ];
  const sent = await sendFromAccount(account, {
    to,
    subject: `Votre avis sur notre intervention — ${company.tradeName}`,
    text: [...paragraphs, googleReviewUrl, "Merci et à bientôt !", signature].join("\n\n"),
    html: html([...paragraphs], { href: googleReviewUrl, label: "Laisser un avis Google" }, `Merci et à bientôt !\n\n${signature}`),
  });
  if (!sent.ok) return { ok: false as const, error: sent.error ?? "Envoi impossible" };
  await prisma.intervention.update({ where: { id }, data: { reviewRequestedAt: new Date() } });
  if (i.leadId) await prisma.activity.create({ data: { type: "EMAIL", title: "Demande d’avis Google envoyée", leadId: i.leadId, userId, metadata: { interventionId: id, to } } }).catch(() => {});
  return { ok: true as const, to };
}

/** Note qu'une demande d'avis est partie par SMS (le SMS s'envoie depuis le téléphone). */
export async function markReviewBySms(id: string, userId: string) {
  const i = await prisma.intervention.update({ where: { id }, data: { reviewRequestedAt: new Date() } });
  if (i.leadId) await prisma.activity.create({ data: { type: "SYSTEM", title: "Demande d’avis Google envoyée par SMS", leadId: i.leadId, userId, metadata: { interventionId: id } } }).catch(() => {});
}
