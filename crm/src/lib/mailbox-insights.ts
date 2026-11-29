import { prisma } from "@/lib/db";
import { readMailbox } from "@/lib/mailbox";
import { mailboxHealth, warmupPool } from "@/lib/warmup";
import { sameDay } from "@/lib/date";
import { campaignPlan, daysSince, domainOf, networkAdvice, warmupTargetNow, type CampaignPlan, type MailboxHealth } from "@/lib/warmup-plan";
import type { OutreachAccount } from "@prisma/client";

export type MailboxInsight = {
  plan: CampaignPlan;
  health: MailboxHealth;
  inWarmupNetwork: boolean;
  warmupDay: number;
  warmupTargetToday: number;
  warmupSentToday: number;
  campaignSentToday: number;
};

export type NetworkInsight = {
  mailboxes: number;
  domains: number;
  advice: { tone: "ok" | "warning"; text: string };
  capacityToday: number;
  capacityTarget: number;
  lastRunAt: Date | null;
};

export async function mailboxInsights(accounts: OutreachAccount[], now = new Date()) {
  const [pool, health, lease] = await Promise.all([
    warmupPool(),
    mailboxHealth(accounts.map((a) => a.id), now),
    prisma.schedulerLease.findUnique({ where: { id: "outreach" } }),
  ]);
  const poolIds = new Set(pool.map((a) => a.id));
  const insights: Record<string, MailboxInsight> = {};
  for (const a of accounts) {
    const plan = campaignPlan(a, health[a.id], now);
    const warmupDay = daysSince(a.warmupStartedAt ?? a.createdAt, now);
    insights[a.id] = {
      plan,
      health: health[a.id],
      inWarmupNetwork: poolIds.has(a.id),
      warmupDay,
      warmupTargetToday: poolIds.has(a.id) ? warmupTargetNow(warmupDay, pool.length, now) : 0,
      warmupSentToday: a.warmupSentResetAt && sameDay(a.warmupSentResetAt, now) ? a.warmupSentToday : 0,
      campaignSentToday: a.sentResetAt && sameDay(a.sentResetAt, now) ? a.sentToday : 0,
    };
  }
  const active = accounts.filter((a) => a.active);
  const network: NetworkInsight = {
    mailboxes: pool.length,
    domains: new Set(pool.map((a) => domainOf(readMailbox(a).fromAddress))).size,
    advice: networkAdvice(pool.length, new Set(pool.map((a) => domainOf(readMailbox(a).fromAddress))).size),
    capacityToday: active.reduce((s, a) => s + insights[a.id].plan.limit, 0),
    capacityTarget: active.reduce((s, a) => s + a.dailyQuota, 0),
    lastRunAt: lease?.lastRunAt ?? null,
  };
  return { insights, network };
}
