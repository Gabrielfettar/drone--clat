import fs from "node:fs";
import path from "node:path";
import { PDFDocument, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import { companyIdentity } from "@/lib/quotes";
import { euros } from "@/lib/quote-math";
import type { Quote, QuoteLine } from "@prisma/client";

/**
 * PDF du devis (A4), généré à la demande à partir des données du devis.
 * Police DejaVu (accents, symbole €). Si une mention légale manque, un bandeau
 * « PROJET » est imprimé : un tel document ne doit pas partir chez le client.
 */

const INK = rgb(0.04, 0.12, 0.22);
const MUTED = rgb(0.32, 0.4, 0.48);
const LINE = rgb(0.86, 0.89, 0.92);
const BLUE = rgb(0, 0.44, 0.76);
const RED = rgb(0.75, 0.16, 0.23);

let fontCache: { regular: Uint8Array; bold: Uint8Array } | null = null;
function fontBytes() {
  if (fontCache) return fontCache;
  const dir = path.join(process.cwd(), "node_modules", "dejavu-fonts-ttf", "ttf");
  fontCache = { regular: fs.readFileSync(path.join(dir, "DejaVuSans.ttf")), bold: fs.readFileSync(path.join(dir, "DejaVuSans-Bold.ttf")) };
  return fontCache;
}

/** Logo de la marque (public/brand). Absent → en-tête texte seul. */
let logoCache: Uint8Array | null | undefined;
function logoBytes() {
  if (logoCache !== undefined) return logoCache;
  try { logoCache = fs.readFileSync(path.join(process.cwd(), "public", "brand", "logo-drone-eclat.png")); }
  catch { logoCache = null; }
  return logoCache;
}

const dateFr = (d: Date) => d.toLocaleDateString("fr-FR", { day: "2-digit", month: "long", year: "numeric", timeZone: "Europe/Paris" });
const qty = (n: number) => n.toLocaleString("fr-FR", { maximumFractionDigits: 2 }).replace(/[  ]/g, " ");

/** Coupe un texte en lignes qui tiennent dans `width`. */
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

export async function quotePdf(quote: Quote & { lines: QuoteLine[] }) {
  const company = companyIdentity();
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const { regular, bold } = fontBytes();
  const f = await doc.embedFont(regular, { subset: true });
  const fb = await doc.embedFont(bold, { subset: true });
  doc.setTitle(`Devis ${quote.number}`);
  doc.setAuthor(company.tradeName);

  const W = 595.28, H = 841.89, M = 44;
  let page: PDFPage = doc.addPage([W, H]);
  let y = H - M;

  const text = (s: string, x: number, yy: number, o: { size?: number; font?: PDFFont; color?: ReturnType<typeof rgb> } = {}) =>
    page.drawText(s, { x, y: yy, size: o.size ?? 9, font: o.font ?? f, color: o.color ?? INK });
  const right = (s: string, xr: number, yy: number, o: { size?: number; font?: PDFFont; color?: ReturnType<typeof rgb> } = {}) =>
    text(s, xr - (o.font ?? f).widthOfTextAtSize(s, o.size ?? 9), yy, o);
  const newPage = () => { page = doc.addPage([W, H]); y = H - M; };
  const ensure = (h: number) => { if (y - h < M + 40) newPage(); };

  if (!company.complete) {
    page.drawRectangle({ x: 0, y: H - 22, width: W, height: 22, color: RED });
    text("PROJET — mentions légales à compléter, document non valable", M, H - 15, { font: fb, size: 9, color: rgb(1, 1, 1) });
    y -= 18;
  }

  // En-tête : logo + entreprise à gauche, devis à droite
  const logo = logoBytes();
  let nameX = M;
  if (logo) {
    const img = await doc.embedPng(logo);
    const s = 46;
    page.drawImage(img, { x: M - 4, y: y - s + 14, width: s, height: s });
    nameX = M + s + 4;
  }
  text(company.tradeName.toUpperCase(), nameX, y, { font: fb, size: 16, color: INK });
  right("DEVIS", W - M, y, { font: fb, size: 16, color: BLUE });
  y -= logo ? 40 : 16;
  const issuer = [
    company.name || "[raison sociale à compléter]",
    company.legalForm || "[forme juridique à compléter]",
    ...(company.address || "[adresse à compléter]").split("\n"),
    `SIRET : ${company.siret || "[à compléter]"}`,
    company.vatFranchise ? "TVA non applicable, art. 293 B du CGI" : `TVA intracommunautaire : ${company.vatNumber || "[à compléter]"}`,
    [company.phone, company.email].filter(Boolean).join(" · "),
  ];
  const meta = [`N° ${quote.number}`, `Date : ${dateFr(quote.sentAt ?? quote.createdAt)}`, `Valable jusqu'au : ${dateFr(quote.validUntil)}`];
  const top = y;
  for (const l of issuer) { text(l, M, y, { size: 8.5, color: MUTED }); y -= 11; }
  let ym = top;
  for (const l of meta) { right(l, W - M, ym, { size: 9, font: l.startsWith("N°") ? fb : f }); ym -= 12; }

  // Client
  y -= 10;
  const boxX = W / 2 + 10, boxW = W / 2 - 10 - M;
  const clientLines = [quote.clientCompany, quote.clientName, ...(quote.clientAddress ?? "").split("\n"), quote.clientEmail, quote.clientPhone].filter((v): v is string => !!v && !!v.trim());
  const boxH = 18 + clientLines.length * 11 + 8;
  page.drawRectangle({ x: boxX, y: y - boxH, width: boxW, height: boxH, borderColor: LINE, borderWidth: 1 });
  text("CLIENT", boxX + 10, y - 14, { font: fb, size: 7.5, color: MUTED });
  let yc = y - 27;
  for (const l of clientLines) { text(l.slice(0, 60), boxX + 10, yc, { size: 9, font: l === quote.clientName && !quote.clientCompany ? fb : f }); yc -= 11; }
  const site = [quote.siteAddress, [quote.sitePostalCode, quote.siteCity].filter(Boolean).join(" ")].filter(Boolean).join(", ");
  text("OBJET", M, y - 14, { font: fb, size: 7.5, color: MUTED });
  let yo = y - 27;
  for (const l of wrap(quote.title, fb, 10, boxX - M - 20)) { text(l, M, yo, { font: fb, size: 10 }); yo -= 13; }
  if (site) for (const l of wrap(`Lieu du chantier : ${site}`, f, 8.5, boxX - M - 20)) { text(l, M, yo, { size: 8.5, color: MUTED }); yo -= 11; }
  y = Math.min(y - boxH, yo) - 18;

  // Tableau des lignes
  const cols = { label: M, qty: 330, unit: 372, pu: 450, total: W - M };
  const header = () => {
    page.drawRectangle({ x: M, y: y - 6, width: W - 2 * M, height: 18, color: rgb(0.95, 0.96, 0.97) });
    text("Désignation", cols.label + 6, y, { font: fb, size: 8 });
    right("Qté", cols.qty + 30, y, { font: fb, size: 8 });
    text("Unité", cols.unit, y, { font: fb, size: 8 });
    right("PU HT", cols.pu + 40, y, { font: fb, size: 8 });
    right("Total HT", cols.total - 6, y, { font: fb, size: 8 });
    y -= 20;
  };
  header();
  for (const l of [...quote.lines].sort((a, b) => a.position - b.position)) {
    const labelLines = wrap(l.label, fb, 9, cols.qty - cols.label - 20);
    const descLines = l.description ? wrap(l.description, f, 8, cols.qty - cols.label - 20) : [];
    const discount = l.discountPct > 0 ? [`Remise ${qty(l.discountPct)} %`] : [];
    const h = labelLines.length * 12 + (descLines.length + discount.length) * 10 + 8;
    if (y - h < M + 40) { newPage(); header(); }
    let yl = y;
    labelLines.forEach((s, i) => { text(s, cols.label + 6, yl, { font: fb, size: 9 }); if (i === 0) {
      right(qty(l.quantity), cols.qty + 30, yl);
      text(l.unit, cols.unit, yl);
      right(euros(l.unitPriceCents), cols.pu + 40, yl);
      right(euros(l.totalHtCents), cols.total - 6, yl, { font: fb });
    } yl -= 12; });
    for (const s of [...descLines, ...discount]) { text(s, cols.label + 6, yl, { size: 8, color: MUTED }); yl -= 10; }
    y = yl - 4;
    page.drawLine({ start: { x: M, y: y + 4 }, end: { x: W - M, y: y + 4 }, thickness: 0.5, color: LINE });
    y -= 6;
  }

  // Totaux
  const sub = quote.lines.reduce((s, l) => s + l.totalHtCents, 0);
  const rows: [string, string, boolean][] = [];
  if (quote.discountPct > 0) {
    rows.push(["Sous-total HT", euros(sub), false]);
    rows.push([`Remise ${qty(quote.discountPct)} %`, `− ${euros(sub - quote.totalHtCents)}`, false]);
  }
  rows.push(["Total HT", euros(quote.totalHtCents), true]);
  rows.push([quote.vatRate === 0 ? "TVA (non applicable)" : `TVA ${qty(quote.vatRate)} %`, euros(quote.totalVatCents), false]);
  rows.push(["Total TTC", euros(quote.totalTtcCents), true]);
  ensure(rows.length * 16 + 20);
  y -= 6;
  for (const [k, v, strong] of rows) {
    if (k === "Total TTC") page.drawRectangle({ x: 340, y: y - 6, width: W - M - 340, height: 20, color: rgb(0.89, 0.95, 0.99) });
    text(k, 350, y, { font: strong ? fb : f, size: k === "Total TTC" ? 10.5 : 9 });
    right(v, W - M - 6, y, { font: strong ? fb : f, size: k === "Total TTC" ? 10.5 : 9 });
    y -= 18;
  }
  if (quote.vatRate === 10) {
    ensure(24);
    for (const l of wrap("TVA à 10 % : travaux sur un logement achevé depuis plus de deux ans ; attestation du client requise.", f, 7.5, W - 2 * M)) { text(l, M, y, { size: 7.5, color: MUTED }); y -= 10; }
  }

  // Conditions
  y -= 10;
  const conditions = [
    ...(quote.conditions ? quote.conditions.split("\n").filter(Boolean) : []),
    `Conditions de paiement : ${company.paymentTerms}`,
    `Devis gratuit, valable jusqu'au ${dateFr(quote.validUntil)}.`,
    ...(company.insurance ? [`Assurance responsabilité civile professionnelle : ${company.insurance}.`] : []),
  ];
  ensure(30);
  text("CONDITIONS", M, y, { font: fb, size: 7.5, color: MUTED });
  y -= 13;
  for (const c of conditions) {
    for (const l of wrap(`• ${c}`, f, 8, W - 2 * M)) { ensure(12); text(l, M, y, { size: 8 }); y -= 10.5; }
    y -= 2;
  }

  // Bon pour accord
  ensure(90);
  y -= 12;
  page.drawRectangle({ x: W / 2 + 10, y: y - 70, width: W / 2 - 10 - M, height: 76, borderColor: LINE, borderWidth: 1 });
  text("BON POUR ACCORD", W / 2 + 20, y - 8, { font: fb, size: 7.5, color: MUTED });
  if (quote.status === "ACCEPTED" && quote.acceptedAt) {
    text(`Accepté en ligne par ${quote.acceptedName ?? "le client"}`, W / 2 + 20, y - 26, { font: fb, size: 9, color: BLUE });
    text(`le ${dateFr(quote.acceptedAt)}`, W / 2 + 20, y - 39, { size: 9 });
  } else {
    text("Date, nom et signature, précédés de la mention", W / 2 + 20, y - 24, { size: 8, color: MUTED });
    text("« Bon pour accord »", W / 2 + 20, y - 35, { size: 8, color: MUTED });
  }
  text("Vous pouvez aussi accepter ce devis en ligne,", M, y - 14, { size: 8, color: MUTED });
  text("depuis le lien reçu par e-mail.", M, y - 25, { size: 8, color: MUTED });

  // Pied de page sur chaque page
  const pages = doc.getPages();
  pages.forEach((p, i) => {
    const foot = `${company.tradeName}${company.name ? ` · ${company.name}` : ""}${company.siret ? ` · SIRET ${company.siret}` : ""} · ${company.website.replace(/^https?:\/\//, "")}`;
    p.drawText(foot, { x: M, y: 24, size: 7, font: f, color: MUTED });
    const n = `${quote.number} · page ${i + 1}/${pages.length}`;
    p.drawText(n, { x: W - M - f.widthOfTextAtSize(n, 7), y: 24, size: 7, font: f, color: MUTED });
  });

  return Buffer.from(await doc.save());
}
