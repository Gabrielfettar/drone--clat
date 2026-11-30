import { NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { fetchGraphLead, leadgenEvents, parseGraphLead, resolvePageToken, validMetaSignature } from "@/lib/meta-leads";
import { ingestMetaLead } from "@/lib/lead-ingest";
import { recordAutomation } from "@/lib/automations";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Webhook Meta « leadgen » : chaque formulaire instantané rempli sur Facebook / Instagram
 * arrive ici et devient une fiche prospect (source « Publicité Meta »).
 * Réglages (Railway) : META_APP_SECRET, META_VERIFY_TOKEN, META_PAGE_ACCESS_TOKEN.
 */

const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

/** Vérification de l'abonnement par Meta (une fois, à la configuration du webhook). */
export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const token = process.env.META_VERIFY_TOKEN ?? "";
  if (q.get("hub.mode") === "subscribe" && token && same(q.get("hub.verify_token") ?? "", token)) {
    return new Response(q.get("hub.challenge") ?? "", { status: 200, headers: { "Content-Type": "text/plain" } });
  }
  return NextResponse.json({ error: "Vérification refusée" }, { status: 403 });
}

export async function POST(req: Request) {
  const secret = process.env.META_APP_SECRET, pageToken = process.env.META_PAGE_ACCESS_TOKEN;
  if (!secret || !pageToken) return NextResponse.json({ error: "Réception Meta non configurée" }, { status: 503 });
  const raw = await req.text();
  if (raw.length > 500_000) return NextResponse.json({ error: "Requête trop volumineuse" }, { status: 413 });
  if (!validMetaSignature(raw, req.headers.get("x-hub-signature-256"), secret)) return NextResponse.json({ error: "Signature invalide" }, { status: 401 });
  let body: unknown;
  try { body = JSON.parse(raw); } catch { return NextResponse.json({ error: "JSON invalide" }, { status: 400 }); }

  const allowedPage = process.env.META_PAGE_ID;
  const leadToken = await resolvePageToken(pageToken, allowedPage);
  let created = 0, failed = 0;
  for (const ev of leadgenEvents(body).slice(0, 20)) {
    if (allowedPage && ev.pageId && ev.pageId !== allowedPage) continue;
    try {
      const fields = parseGraphLead(await fetchGraphLead(ev.leadgenId, leadToken));
      const r = await ingestMetaLead(ev.leadgenId, fields);
      if ("leadId" in r && r.leadId) {
        created += 1;
        await recordAutomation("meta.leads", `Formulaire Meta : ${fields.name || fields.email || "prospect"}${fields.campaign ? ` (${fields.campaign})` : ""}`, `/leads/${r.leadId}`);
      }
    } catch (e) {
      failed += 1;
      console.error("[meta-leads] lead", ev.leadgenId, e instanceof Error ? e.message : e);
    }
  }
  // Une erreur renvoie 500 : Meta renverra la notification plus tard (l'enregistrement est idempotent).
  return NextResponse.json({ ok: failed === 0, created, failed }, { status: failed ? 500 : 200 });
}
