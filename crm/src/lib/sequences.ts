import { prisma } from "@/lib/db";
import { emailTrackingUrl } from "@/lib/email-tracking";
import { campaignEmail } from "@/lib/campaign-email";
import { requireCampaignReview } from "@/lib/campaign-review";
import { createCallTask, createLinkedInTask, sendFromAccount } from "@/lib/outreach-providers";
import { buildVars, chooseChannel, matchesStepCondition, OPT_OUT_TAG, renderTemplate, type OutreachChannel, type SequenceStep } from "@/lib/outreach";
import { readMailbox } from "@/lib/mailbox";
import { mailboxHealth } from "@/lib/warmup";
import { CAMPAIGN_WINDOW, campaignPlan, campaignSendSlot, nextWindowStart, pacedAllowance, windowProgress } from "@/lib/warmup-plan";
import { sameDay, startOfDay, addDays, addHours } from "@/lib/date";
import type { OutreachAccount, Sequence } from "@prisma/client";

const jitter = (minutes: number) => Math.round(Math.random() * minutes * 60_000);
/** Next campaign slot tomorrow or later (office hours, weekdays). */
const tomorrowSlot = () => new Date(nextWindowStart(CAMPAIGN_WINDOW, startOfDay(addDays(new Date(), 1))).getTime() + jitter(45));

export async function findDueEnrollments(take = 100, filter: { sequenceId?: string; ownerId?: string } = {}) {
  const now = new Date();
  return prisma.sequenceEnrollment.findMany({
    where: {
      status: "ACTIVE",
      scheduledAt: { lte: now },
      ...(filter.sequenceId ? { sequenceId: filter.sequenceId } : {}),
      ...(filter.ownerId ? { ownerId: filter.ownerId } : {}),
      sequence: { status: "ACTIVE", OR: [{ startAt: { lte: now } }, { startAt: null }], AND: { OR: [{ kind: "FOLLOW_UP" }, { approvedAt: { not: null } }] } },
    },
    take,
    orderBy: { scheduledAt: "asc" },
    select: { id: true },
  });
}

async function resetDailyCounter(account: OutreachAccount) {
  if (!account.sentResetAt || !sameDay(account.sentResetAt, new Date())) {
    const reset = await prisma.outreachAccount.updateMany({ where: { id: account.id, sentResetAt: account.sentResetAt }, data: { sentToday: 0, sentResetAt: new Date() } });
    account.sentToday = reset.count ? 0 : (await prisma.outreachAccount.findUnique({ where: { id: account.id }, select: { sentToday: true } }))?.sentToday ?? account.sentToday;
  }
}

type SenderPick = { account: OutreachAccount; retry?: undefined } | { account: null; retry: Date };

/**
 * Sender mailbox for the next email, rotating across the campaign's mailboxes.
 * Each mailbox is limited by its warm-up phase and measured deliverability, and its daily
 * volume is spread over office hours. A prospect keeps the mailbox that wrote to them first,
 * so follow-ups stay in the same conversation.
 */
async function pickSender(sequence: Sequence, ownerId: string, preferredId?: string | null): Promise<SenderPick> {
  const ids = sequence.senderAccountIds.length ? sequence.senderAccountIds : sequence.accountId ? [sequence.accountId] : [];
  const accounts = await prisma.outreachAccount.findMany({
    where: { ownerId, channel: "EMAIL", kind: "OUTREACH", active: true, ...(ids.length ? { id: { in: ids } } : {}) },
    orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }],
  });
  const preferred = preferredId ? accounts.find((a) => a.id === preferredId) : undefined;
  const pool = preferred ? [preferred] : ids.length ? accounts : accounts.slice(0, 1);
  if (!pool.length) return { account: null, retry: addHours(new Date(), 1) };

  const now = new Date();
  const progress = windowProgress(CAMPAIGN_WINDOW, now);
  const health = await mailboxHealth(pool.map((a) => a.id), now);
  const scored = [];
  for (const a of pool) {
    await resetDailyCounter(a);
    // Follow-ups go to people who are expecting them: the cold-prospecting warm-up phases do not
    // apply, only the mailbox's daily quota and a suspension when deliverability is poor.
    const plan = campaignPlan(a, health[a.id], now);
    const limit = sequence.kind === "FOLLOW_UP" ? (plan.tone === "blocked" ? 0 : a.dailyQuota) : plan.limit;
    scored.push({ a, limit, paced: pacedAllowance(limit, progress) });
  }
  const ready = scored.filter((s) => s.a.sentToday < s.paced && (!s.a.nextCampaignAt || s.a.nextCampaignAt <= now)).sort((x, y) => x.a.sentToday / x.limit - y.a.sentToday / y.limit);
  for (const candidate of ready) {
    const nextCampaignAt = campaignSendSlot(Math.min(candidate.limit, sequence.dailyLimit ?? candidate.limit), now);
    if (!nextCampaignAt) continue;
    const claimed = await prisma.outreachAccount.updateMany({
      where: { id: candidate.a.id, active: true, sentToday: { lt: candidate.paced }, OR: [{ nextCampaignAt: null }, { nextCampaignAt: { lte: now } }] },
      data: { nextCampaignAt },
    });
    if (claimed.count) return { account: candidate.a };
  }
  // Quota left for today but not yet "due" in the spread schedule → retry shortly; otherwise tomorrow.
  const retries = scored.filter((s) => s.a.sentToday < s.limit).map((s) => s.a.nextCampaignAt && s.a.nextCampaignAt > now ? s.a.nextCampaignAt : new Date(now.getTime() + 10 * 60_000 + jitter(5)));
  return retries.length && progress >= 0
    ? { account: null, retry: new Date(Math.min(...retries.map((date) => date.getTime()))) }
    : { account: null, retry: tomorrowSlot() };
}

async function countSequenceMessagesToday(sequenceId: string) {
  return prisma.outreachMessage.count({
    where: { enrollment: { sequenceId }, channel: "EMAIL", sentAt: { gte: startOfDay(new Date()) } },
  });
}

async function advance(enrollmentId: string, currentStep: number, delayHours: number) {
  await prisma.sequenceEnrollment.update({
    where: { id: enrollmentId },
    data: { currentStep: currentStep + 1, scheduledAt: addHours(new Date(), Math.max(delayHours, 1)) },
  });
}

const postpone = (id: string, until: Date) => prisma.sequenceEnrollment.update({ where: { id }, data: { scheduledAt: until } });

export async function executeEnrollment(enrollmentId: string) {
  // Claim the enrollment so that two concurrent runs (scheduler + "Envoyer maintenant") never email twice.
  const claimed = await prisma.sequenceEnrollment.updateMany({
    where: { id: enrollmentId, status: "ACTIVE", scheduledAt: { lte: new Date() } },
    data: { scheduledAt: addHours(new Date(), 0.25) },
  });
  if (!claimed.count) return;

  const enrollment = await prisma.sequenceEnrollment.findUnique({
    where: { id: enrollmentId },
    include: { sequence: true, lead: { include: { company: { select: { name: true } } } } },
  });
  if (!enrollment || enrollment.status !== "ACTIVE" || enrollment.sequence.status !== "ACTIVE") return;
  const { lead, sequence } = enrollment;
  if (!(await requireCampaignReview(sequence))) return;

  if (lead.tags.includes(OPT_OUT_TAG)) {
    await prisma.sequenceEnrollment.update({ where: { id: enrollment.id }, data: { status: "OPTED_OUT", scheduledAt: null } });
    return;
  }

  const steps = sequence.steps as unknown as SequenceStep[];
  if (enrollment.currentStep >= steps.length) {
    const replied = await prisma.outreachMessage.count({ where: { enrollmentId, repliedAt: { not: null } } }) > 0;
    await prisma.sequenceEnrollment.update({ where: { id: enrollment.id }, data: { status: replied ? "REPLIED" : "COMPLETED", scheduledAt: null } });
    return;
  }

  const step = steps[enrollment.currentStep];
  const replied = await prisma.outreachMessage.count({ where: { enrollmentId, repliedAt: { not: null } } }) > 0;
  if (!matchesStepCondition(step, replied)) {
    await prisma.outreachMessage.create({ data: { enrollmentId, stepIndex: enrollment.currentStep, channel: step.channel, subject: step.subject, body: step.body, status: "SKIPPED", error: replied ? "Le prospect a répondu" : "Aucune réponse reçue à cette échéance" } });
    await advance(enrollmentId, enrollment.currentStep, step.delayHours);
    return;
  }
  const overrides = (enrollment.channelOverrides ?? {}) as Record<string, OutreachChannel>;
  const chosenChannel = chooseChannel(step, { email: lead.email, linkedinUrl: lead.linkedinUrl }, overrides[String(enrollment.currentStep)]);
  const channel = chosenChannel === "EMAIL" && !steps.some((item) => item.channel === "EMAIL") ? null : chosenChannel;
  const vars = buildVars({ ...lead, companyName: lead.company?.name ?? lead.companyName ?? "" });
  // Personalised content for this prospect (e.g. the AI proposal email) replaces the template.
  const custom = ((enrollment.customSteps ?? {}) as Record<string, { subject?: string; body?: string }>)[String(enrollment.currentStep)];
  const subject = renderTemplate(custom?.subject ?? step.subject ?? "", vars);
  const body = renderTemplate(custom?.body || step.body, vars);

  if (!channel) {
    await prisma.outreachMessage.create({
      data: { enrollmentId: enrollment.id, stepIndex: enrollment.currentStep, channel: step.channel, subject, body, status: "SKIPPED", error: chosenChannel === "EMAIL" ? "Aucun repli email autorisé pour une séquence sans étape email" : "Ni email ni LinkedIn pour ce prospect" },
    });
    await advance(enrollment.id, enrollment.currentStep, step.delayHours);
    return;
  }

  if (channel === "CALL") {
    await createCallTask({
      leadId: lead.id,
      ownerId: enrollment.ownerId,
      title: `Appeler ${lead.firstName} ${lead.lastName} — ${sequence.name} (étape ${enrollment.currentStep + 1})`,
      script: body,
      phone: lead.phone,
    });
    await prisma.outreachMessage.create({
      data: { enrollmentId: enrollment.id, stepIndex: enrollment.currentStep, channel, body, status: "SENT", sentAt: new Date(), error: "Tâche d’appel créée" },
    });
    await advance(enrollment.id, enrollment.currentStep, step.delayHours);
    return;
  }

  if (channel === "LINKEDIN") {
    await createLinkedInTask({ leadId: lead.id, ownerId: enrollment.ownerId, profileUrl: lead.linkedinUrl ?? "", body });
    await prisma.outreachMessage.create({
      data: { enrollmentId: enrollment.id, stepIndex: enrollment.currentStep, channel, body, status: "SENT", sentAt: new Date(), error: "Tâche LinkedIn créée (envoi manuel)" },
    });
    await advance(enrollment.id, enrollment.currentStep, step.delayHours);
    return;
  }

  // Prospecting emails only leave during office hours on weekdays (Paris time).
  if (windowProgress(CAMPAIGN_WINDOW) < 0) {
    await postpone(enrollment.id, new Date(nextWindowStart(CAMPAIGN_WINDOW).getTime() + jitter(45)));
    return;
  }
  if ((sequence.dailyLimit ?? Infinity) <= (await countSequenceMessagesToday(sequence.id))) {
    await postpone(enrollment.id, tomorrowSlot());
    return;
  }
  const previous = await prisma.outreachMessage.findFirst({
    where: { enrollmentId: enrollment.id, channel: "EMAIL", sentAt: { not: null } },
    orderBy: { stepIndex: "desc" },
    select: { subject: true, externalId: true, accountId: true },
  });
  const pick = await pickSender(sequence, enrollment.ownerId, previous?.accountId);
  if (!pick.account) {
    await postpone(enrollment.id, pick.retry);
    return;
  }
  const account = pick.account;

  // Follow-ups without a subject are sent as a reply in the same thread.
  const threaded = !subject.trim() && previous?.subject ? previous : null;
  const finalSubject = subject.trim() || (threaded ? `Re: ${threaded.subject!.replace(/^re:\s*/i, "")}` : "Drone Éclat");

  const message = await prisma.outreachMessage.create({
    data: { enrollmentId: enrollment.id, accountId: account.id, stepIndex: enrollment.currentStep, channel, subject: finalSubject, body, recipientEmail: lead.email ?? "", status: "PENDING" },
  });
  const trackingUrl = emailTrackingUrl(message.id);
  if (trackingUrl) await prisma.outreachMessage.update({ where: { id: message.id }, data: { trackingEnabled: true } });
  const stillActive = await prisma.sequenceEnrollment.count({ where: { id: enrollmentId, status: "ACTIVE", sequence: { status: "ACTIVE", updatedAt: sequence.updatedAt }, lead: { NOT: { tags: { has: OPT_OUT_TAG } } } } });
  const hasReplyNow = await prisma.outreachMessage.count({ where: { enrollmentId, repliedAt: { not: null } } }) > 0;
  if (!stillActive || !matchesStepCondition(step, hasReplyNow) || !(await requireCampaignReview(sequence))) {
    await prisma.outreachMessage.update({ where: { id: message.id }, data: { status: "SKIPPED", error: "Campagne, réponse ou prospect modifié avant envoi" } });
    return;
  }
  const result = await sendFromAccount(account, {
    to: lead.email ?? "",
    subject: finalSubject,
    ...campaignEmail(body, readMailbox(account).signature, sequence.presentation),
    inReplyTo: threaded?.externalId ?? undefined,
    trackingUrl,
  });
  await prisma.outreachMessage.update({
    where: { id: message.id },
    data: { status: result.ok ? "SENT" : result.failureKind === "REJECTED" ? "REJECTED" : "FAILED", externalId: result.messageId, error: result.error, sentAt: result.ok ? result.acceptedAt ?? new Date() : null },
  });

  if (!result.ok) {
    if (result.failureKind === "REJECTED") {
      await prisma.sequenceEnrollment.update({ where: { id: enrollment.id }, data: { status: "REJECTED", scheduledAt: null } });
      return;
    }
    const failures = await prisma.outreachMessage.count({ where: { enrollmentId: enrollment.id, stepIndex: enrollment.currentStep, status: "FAILED" } });
    if (failures >= 3) await prisma.sequenceEnrollment.update({ where: { id: enrollment.id }, data: { status: "ERROR", scheduledAt: null } });
    else await postpone(enrollment.id, addHours(new Date(), 2));
    return;
  }
  await prisma.outreachAccount.update({ where: { id: account.id }, data: { sentToday: { increment: 1 } } });
  await prisma.lead.update({
    where: { id: lead.id },
    data: { lastContactAt: new Date(), ...(lead.status === "NEW" ? { status: "CONTACTED" as const } : {}) },
  });
  await prisma.activity.create({
    data: { type: "EMAIL", title: `Email campagne « ${sequence.name} » (étape ${enrollment.currentStep + 1})`, description: finalSubject, leadId: lead.id, userId: enrollment.ownerId },
  });
  await advance(enrollment.id, enrollment.currentStep, step.delayHours);
}

export async function runSequences(batch = 100, filter: { sequenceId?: string; ownerId?: string } = {}) {
  const due = await findDueEnrollments(batch, filter);
  for (const e of due) await executeEnrollment(e.id);
  return due.length;
}
