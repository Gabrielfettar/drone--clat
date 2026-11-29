import { prisma } from "@/lib/db";
import { signalRate } from "@/lib/email-signals";

export async function campaignEmailStats(sequenceId: string) {
  const where = { channel: "EMAIL" as const, enrollment: { sequenceId } };
  const acceptedWhere = { ...where, sentAt: { not: null } };
  const [groups, attempts, contacted, replied, uncertainReplies, perStep] = await Promise.all([
    prisma.outreachMessage.groupBy({ by: ["status", "trackingEnabled"], where: acceptedWhere, _count: { sentAt: true, openedAt: true, openCandidateAt: true, automatedOpenAt: true, deliveredAt: true, bouncedAt: true, deferredAt: true } }),
    prisma.outreachMessage.groupBy({ by: ["status"], where: { ...where, sentAt: null }, _count: true }),
    prisma.sequenceEnrollment.count({ where: { sequenceId, messages: { some: { channel: "EMAIL", sentAt: { not: null } } } } }),
    prisma.sequenceEnrollment.count({ where: { sequenceId, messages: { some: { channel: "EMAIL", repliedAt: { not: null }, replyEvidence: "THREAD" } } } }),
    prisma.sequenceEnrollment.count({ where: { sequenceId, AND: [{ messages: { some: { channel: "EMAIL", repliedAt: { not: null }, OR: [{ replyEvidence: "ADDRESS" }, { replyEvidence: null }] } } }, { messages: { none: { channel: "EMAIL", repliedAt: { not: null }, replyEvidence: "THREAD" } } }] } }),
    prisma.outreachMessage.groupBy({ by: ["stepIndex", "trackingEnabled"], where: acceptedWhere, _count: { sentAt: true, openCandidateAt: true, automatedOpenAt: true, bouncedAt: true, deliveredAt: true } }),
  ]);
  const accepted = groups.reduce((sum, group) => sum + group._count.sentAt, 0);
  const tracked = groups.filter((group) => group.trackingEnabled).reduce((sum, group) => sum + group._count.sentAt, 0);
  const opened = groups.filter((group) => group.trackingEnabled).reduce((sum, group) => sum + group._count.openCandidateAt, 0);
  const automated = groups.filter((group) => group.trackingEnabled).reduce((sum, group) => sum + group._count.automatedOpenAt, 0);
  const delivered = groups.filter((group) => group.status !== "BOUNCED").reduce((sum, group) => sum + group._count.deliveredAt, 0);
  const bounced = groups.reduce((sum, group) => sum + group._count.bouncedAt, 0);
  const deferred = groups.reduce((sum, group) => sum + group._count.deferredAt, 0);
  const legacyOpens = groups.filter((group) => !group.trackingEnabled).reduce((sum, group) => sum + group._count.openedAt, 0);
  return {
    contacted, accepted, tracked, opened, automated, delivered, bounced, deferred, legacyOpens, replied, uncertainReplies,
    withoutReceipt: Math.max(0, accepted - delivered - bounced),
    technicalFailures: attempts.find((group) => group.status === "FAILED")?._count ?? 0,
    rejected: attempts.find((group) => group.status === "REJECTED")?._count ?? 0,
    openRate: signalRate(opened, tracked), replyRate: signalRate(replied, contacted),
    perStep: [...new Set(perStep.map((group) => group.stepIndex))].map((stepIndex) => {
      const rows = perStep.filter((group) => group.stepIndex === stepIndex);
      const sent = rows.reduce((sum, row) => sum + row._count.sentAt, 0);
      const eligible = rows.filter((row) => row.trackingEnabled).reduce((sum, row) => sum + row._count.sentAt, 0);
      const candidates = rows.filter((row) => row.trackingEnabled).reduce((sum, row) => sum + row._count.openCandidateAt, 0);
      return { stepIndex, accepted: sent, tracked: eligible, opened: candidates, rate: signalRate(candidates, eligible) };
    }),
  };
}
export type CampaignEmailStats = Awaited<ReturnType<typeof campaignEmailStats>>;
