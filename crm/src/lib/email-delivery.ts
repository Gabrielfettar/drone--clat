import { Prisma, type OutreachAccount } from "@prisma/client";
import { prisma } from "@/lib/db";
import type { DeliverySignal } from "@/lib/email-signals";

export async function processDeliveryReports(account: OutreachAccount) {
  const reports = await prisma.inboxMessage.findMany({ where: { accountId: account.id, ownerId: account.ownerId, deliveryCheckedAt: null, deliverySignals: { not: Prisma.DbNull } }, select: { id: true, deliverySignals: true, receivedAt: true, createdAt: true }, orderBy: { createdAt: "asc" }, take: 100 });
  for (const report of reports) {
    const signals = Array.isArray(report.deliverySignals) ? report.deliverySignals as unknown as DeliverySignal[] : [];
    let complete = true;
    for (const signal of signals) {
      const message = await prisma.outreachMessage.findFirst({
        where: { externalId: signal.messageId, accountId: account.id, channel: "EMAIL", enrollment: { ownerId: account.ownerId }, OR: [{ recipientEmail: { equals: signal.recipient, mode: "insensitive" } }, { recipientEmail: null, enrollment: { lead: { email: { equals: signal.recipient, mode: "insensitive" } } } }] },
        include: { enrollment: { select: { id: true, ownerId: true, leadId: true } } },
      });
      if (!message || (!message.sentAt && message.status === "PENDING")) { complete = false; continue; }
      if (!message.sentAt || report.receivedAt.getTime() < message.sentAt.getTime() - 60000) continue;
      await prisma.inboxMessage.update({ where: { id: report.id }, data: { leadId: message.enrollment.leadId } });
      const diagnostic = `Rapport DSN ${signal.status} : ${signal.diagnostic || signal.action}`.slice(0, 1500);
      const eventAt = report.receivedAt;
      await prisma.$transaction(async (tx) => {
        if (signal.action === "failed") {
          const changed = await tx.outreachMessage.updateMany({ where: { id: message.id, bouncedAt: null, repliedAt: null }, data: { status: "BOUNCED", bouncedAt: eventAt, deferredAt: null, error: diagnostic } });
          if (!changed.count) return;
          await tx.sequenceEnrollment.updateMany({ where: { id: message.enrollmentId, status: { in: ["ACTIVE", "PAUSED"] }, lead: { email: { equals: signal.recipient, mode: "insensitive" } }, messages: { none: { repliedAt: { gte: message.sentAt! } } } }, data: { status: "BOUNCED", scheduledAt: null } });
        } else if (signal.action === "delivered") {
          const changed = await tx.outreachMessage.updateMany({ where: { id: message.id, deliveredAt: null, bouncedAt: null }, data: { deliveredAt: eventAt, deferredAt: null, error: null } });
          if (!changed.count) return;
          await tx.outreachMessage.updateMany({ where: { id: message.id, status: "SENT", repliedAt: null, bouncedAt: null }, data: { status: "DELIVERED" } });
        } else {
          const changed = await tx.outreachMessage.updateMany({ where: { id: message.id, deliveredAt: null, bouncedAt: null, deferredAt: null }, data: { deferredAt: eventAt, error: diagnostic } });
          if (!changed.count) return;
        }
        await tx.activity.create({ data: { type: "EMAIL", title: signal.action === "failed" ? "Non-livraison signalée par le serveur destinataire" : signal.action === "delivered" ? "Livraison signalée par un rapport serveur" : "Retard de livraison signalé par le serveur", description: diagnostic, userId: account.ownerId, leadId: message.enrollment.leadId, metadata: { outreachMessageId: message.id, inboxMessageId: report.id } } });
      });
    }
    if (complete || Date.now() - report.createdAt.getTime() > 3_600_000) await prisma.inboxMessage.update({ where: { id: report.id }, data: { deliveryCheckedAt: new Date() } });
  }
}
