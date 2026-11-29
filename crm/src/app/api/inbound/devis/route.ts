import { NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { ingestWebsiteLead, type WebsiteLead } from "@/lib/lead-ingest";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Réception directe des demandes de devis du site vitrine.
 * Le site envoie le même JSON que pour le Google Sheet : { lead: {...}, photosUrl? }
 * avec l'en-tête `x-inbound-secret` = CRM_INBOUND_SECRET (même valeur côté site).
 */
function authorized(header: string | null) {
  const secret = process.env.CRM_INBOUND_SECRET ?? "";
  if (!secret || !header) return false;
  const a = Buffer.from(secret), b = Buffer.from(header);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function POST(req: Request) {
  if (!process.env.CRM_INBOUND_SECRET) return NextResponse.json({ error: "Réception non configurée (CRM_INBOUND_SECRET)" }, { status: 503 });
  if (!authorized(req.headers.get("x-inbound-secret"))) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });
  const raw = await req.text();
  if (raw.length > 200_000) return NextResponse.json({ error: "Requête trop volumineuse" }, { status: 413 });
  let body: { lead?: WebsiteLead; photosUrl?: string };
  try { body = JSON.parse(raw); } catch { return NextResponse.json({ error: "JSON invalide" }, { status: 400 }); }
  const lead = body.lead;
  if (!lead || typeof lead !== "object" || (!lead.name && !lead.email && !lead.phone)) return NextResponse.json({ error: "Demande incomplète" }, { status: 400 });
  // Champs texte uniquement, bornés : la demande vient d'Internet.
  const clean: WebsiteLead = {};
  for (const [k, v] of Object.entries(lead)) {
    if (typeof v === "string") (clean as Record<string, unknown>)[k] = v.slice(0, 2000);
    else if (typeof v === "number" && Number.isFinite(v)) (clean as Record<string, unknown>)[k] = v;
    else if (Array.isArray(v)) (clean as Record<string, unknown>)[k] = v.filter((x) => typeof x === "string").slice(0, 20).map((x: string) => x.slice(0, 500));
  }
  if (body.photosUrl && typeof body.photosUrl === "string" && /^https:\/\//.test(body.photosUrl)) clean.photosUrl = body.photosUrl.slice(0, 1000);
  if (clean.priority && !["Haute", "Normale"].includes(clean.priority)) delete clean.priority;
  const result = await ingestWebsiteLead(clean);
  return NextResponse.json({ ok: true, ...result });
}
