import { prisma } from "@/lib/db";
import { runComplianceAlerts } from "@/lib/compliance";
import { syncInboxes } from "@/lib/inbox";
import { runSequences } from "@/lib/sequences";
import { runWarmupTick } from "@/lib/warmup";
import { archiveCallsToDrive } from "@/lib/drive-archive";
import { enrichLinkedInBatch } from "@/lib/linkedin";
import { ingestEmailLeads, ingestWebsiteLeads, revalueOpenDeals } from "@/lib/lead-ingest";
import { sendDueFollowUps } from "@/lib/lead-followups";
import { estimatePendingRoofs } from "@/lib/roof-estimate";
import { disabledAutomations } from "@/lib/automations";
import { AUTOMATION_RULES, ruleEnabled } from "@/lib/automation-rules";

const LEASE_ID = "outreach";
const LEASE_MS = 25 * 60_000; // a cycle may include AI generations; overlapping ticks are simply skipped
const INTERVAL_MS = 10 * 60_000;

async function acquireLease(now: Date) {
  await prisma.schedulerLease.createMany({ data: [{ id: LEASE_ID, lockedUntil: new Date(0) }], skipDuplicates: true });
  const res = await prisma.schedulerLease.updateMany({ where: { id: LEASE_ID, lockedUntil: { lt: now } }, data: { lockedUntil: new Date(now.getTime() + LEASE_MS) } });
  return res.count === 1;
}

/**
 * Full outreach cycle: read replies first (so prospects who answered are not emailed again),
 * then run the warm-up network, then send due campaign emails.
 * A database lease guarantees a single run at a time, even with several instances or an external cron.
 */
export async function runOutreachCycle() {
  const now = new Date();
  if (!(await acquireLease(now))) return { skipped: true as const };
  const result: Record<string, unknown> = { startedAt: now.toISOString() };
  // Each step is isolated: a failing integration never blocks the others.
  // Interrupteurs de /automations : une étape coupée est sautée et notée « disabled ».
  const disabled = await disabledAutomations();
  const step = async (name: string, fn: () => Promise<unknown>) => {
    const rule = AUTOMATION_RULES.find((r) => r.step === name);
    if (rule && !ruleEnabled(disabled, rule.id)) {
      result[name] = { disabled: true };
      return;
    }
    try {
      result[name] = await fn();
    } catch (e) {
      result[name] = { error: e instanceof Error ? e.message : String(e) };
      console.error(`[outreach] ${name} failed`, e);
    }
  };
  try {
    await step("inbox", async () => {
      const inbox = await syncInboxes();
      return { mailboxes: inbox.length, newEmails: inbox.reduce((s, r) => s + r.fetched, 0), errors: inbox.filter((r) => r.error).length };
    });
    await step("inboundEmails", () => ingestEmailLeads());
    await step("websiteLeads", () => ingestWebsiteLeads());
    await step("dealValues", () => revalueOpenDeals());
    await step("compliance", () => runComplianceAlerts(now));
    await step("roofEstimates", () => estimatePendingRoofs());
    await step("driveArchive", () => archiveCallsToDrive());
    await step("linkedin", () => enrichLinkedInBatch());
    await step("warmup", () => runWarmupTick());
    await step("leadFollowUps", () => sendDueFollowUps());
    await step("campaignsProcessed", () => runSequences());
    return { skipped: false as const, ...result };
  } finally {
    await prisma.schedulerLease.update({
      where: { id: LEASE_ID },
      data: { lockedUntil: new Date(), lastRunAt: new Date(), lastResult: JSON.parse(JSON.stringify(result)) },
    }).catch(() => undefined);
  }
}

const globalForScheduler = globalThis as unknown as { outreachScheduler?: NodeJS.Timeout };

/** In-app scheduler, started once per server process (see src/instrumentation.ts). */
export function startOutreachScheduler() {
  if (globalForScheduler.outreachScheduler) return;
  const tick = () => runOutreachCycle().catch((e) => console.error("[outreach] cycle failed", e));
  globalForScheduler.outreachScheduler = setInterval(tick, INTERVAL_MS);
  setTimeout(tick, 60_000);
  console.log("[outreach] scheduler started (every 10 min)");
}
