import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { syncInboxes } from "@/lib/inbox";
import { ingestEmailLeads, ingestWebsiteLeads, resetInboundCheckpoints, revalueOpenDeals } from "@/lib/lead-ingest";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

/**
 * Manual "scan for new inbound leads": pulls the latest mail from the
 * connected mailboxes, reads the website Google Sheet, then runs the
 * qualified ingestion (interest check, enrichment, deal, task) plus the
 * backfill review of previously created email leads.
 */
export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });

  // {full:true} → re-evaluate every sender of the last 90 days, not just unchecked ones
  const { full } = (await req.json().catch(() => ({}))) as { full?: boolean };
  if (full) await resetInboundCheckpoints();

  const result: Record<string, unknown> = {};
  try {
    const inbox = await syncInboxes();
    result.fetched = inbox.reduce((s, r) => s + r.fetched, 0);
  } catch (e) {
    result.inboxError = e instanceof Error ? e.message : String(e);
  }
  try {
    result.emails = await ingestEmailLeads();
  } catch (e) {
    result.emailsError = e instanceof Error ? e.message : String(e);
  }
  try {
    result.website = await ingestWebsiteLeads();
  } catch (e) {
    result.websiteError = e instanceof Error ? e.message : String(e);
  }
  try {
    result.deals = await revalueOpenDeals(30);
  } catch (e) {
    result.dealsError = e instanceof Error ? e.message : String(e);
  }
  return NextResponse.json(result);
}
