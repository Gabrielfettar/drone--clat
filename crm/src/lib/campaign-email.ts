import { z } from "zod";
import { composeEmailBody, OPT_OUT_FOOTER } from "./outreach";

const assetUrl = z.union([z.literal(""), z.string().url().max(2000).refine((value) => value.startsWith("https://"), "Lien HTTPS requis")]).default("");
export const campaignPresentationSchema = z.object({
  style: z.enum(["plain", "branded"]).default("branded"),
  brandName: z.string().trim().max(120).default("Drone Éclat"),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).default("#12233E"),
  accent: z.string().regex(/^#[0-9a-fA-F]{6}$/).default("#B58A3C"),
  logoUrl: assetUrl, heroUrl: assetUrl, ctaUrl: assetUrl,
  ctaLabel: z.string().trim().max(100).default("En savoir plus"),
}).strict();
export type CampaignPresentation = z.infer<typeof campaignPresentationSchema>;
export const defaultCampaignPresentation = campaignPresentationSchema.parse({});
const escape = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

export function campaignEmail(body: string, signature: string, input: unknown) {
  const text = composeEmailBody(body, signature);
  const parsed = campaignPresentationSchema.safeParse(input);
  const p = parsed.success ? parsed.data : { ...defaultCampaignPresentation, style: "plain" as const };
  const paragraphs = (value: string) => escape(value).replace(/\n/g, "<br>");
  if (p.style === "plain") return { text, html: `<div style="font-family:Arial,sans-serif;font-size:14px;line-height:1.6">${paragraphs(text)}</div>` };
  const rgb = [1, 3, 5].map((offset) => parseInt(p.color.slice(offset, offset + 2), 16));
  const foreground = (rgb[0] * 299 + rgb[1] * 587 + rgb[2] * 114) / 1000 >= 150 ? "#172033" : "#ffffff";
  const html = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0;padding:0;background:#f2f4f7;color:#1f2937"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f2f4f7"><tr><td align="center" style="padding:28px 12px"><table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;background:#ffffff;border-radius:12px"><tr><td style="padding:24px 32px;background:${p.color};border-bottom:4px solid ${p.accent}">${p.logoUrl ? `<img src="${escape(p.logoUrl)}" alt="${escape(p.brandName)}" width="160" style="display:block;max-width:160px;height:auto;border:0">` : `<span style="font-family:Arial,sans-serif;font-size:24px;font-weight:bold;color:${foreground}">${escape(p.brandName)}</span>`}</td></tr>${p.heroUrl ? `<tr><td><img src="${escape(p.heroUrl)}" alt="Illustration de ${escape(p.brandName)}" width="600" style="display:block;width:100%;max-width:600px;height:auto;border:0"></td></tr>` : ""}<tr><td style="padding:32px;font-family:Arial,sans-serif;font-size:16px;line-height:1.7">${paragraphs(body)}${p.ctaUrl ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin-top:24px"><tr><td bgcolor="${p.color}" style="padding:13px 22px;border-radius:6px"><a href="${escape(p.ctaUrl)}" style="color:${foreground};font-family:Arial,sans-serif;font-size:15px;font-weight:bold;text-decoration:none">${escape(p.ctaLabel)}</a></td></tr></table>` : ""}${signature ? `<p style="margin-top:28px;padding-top:20px;border-top:1px solid #e5e7eb;font-size:14px;color:#4b5563">${paragraphs(signature)}</p>` : ""}</td></tr><tr><td style="padding:20px 32px;background:#f8fafc;font-family:Arial,sans-serif;font-size:12px;line-height:1.6;color:#64748b"><strong>${escape(p.brandName)}</strong><br>${escape(OPT_OUT_FOOTER)}</td></tr></table></td></tr></table></body></html>`;
  return { text, html };
}
