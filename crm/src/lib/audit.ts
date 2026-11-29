import { prisma } from "@/lib/db";

export async function logAudit(opts: {
  userId?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  metadata?: Record<string, unknown>;
}) {
  try {
    await prisma.auditLog.create({
      data: {
        userId: opts.userId ?? null,
        action: opts.action,
        entityType: opts.entityType,
        entityId: opts.entityId ?? null,
        metadata: (opts.metadata ?? {}) as object,
      },
    });
  } catch {
    /* never block on audit failure */
  }
}
