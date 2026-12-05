import { prisma } from "@/lib/db";
import { isAutomationOn, recordAutomation } from "@/lib/automations";

/**
 * Espace client : messages échangés avec l'équipe, stockés comme notes de la fiche
 * (Activity type NOTE, metadata.channel = "client-space") pour rester dans l'historique du CRM.
 */
export const CLIENT_CHANNEL = "client-space";

export type ClientMessage = { id: string; from: "client" | "team"; author: string | null; text: string; at: Date };

export async function clientMessages(leadId: string, take = 100): Promise<ClientMessage[]> {
  const rows = await prisma.activity.findMany({
    where: { leadId, type: "NOTE", metadata: { path: ["channel"], equals: CLIENT_CHANNEL } },
    orderBy: { createdAt: "asc" },
    take,
    select: { id: true, description: true, metadata: true, createdAt: true, user: { select: { name: true } } },
  });
  return rows.map((r) => ({
    id: r.id,
    from: (r.metadata as { from?: string } | null)?.from === "client" ? "client" : "team",
    author: r.user?.name ?? null,
    text: r.description ?? "",
    at: r.createdAt,
  }));
}

/** Tâche pour le responsable de la fiche (ou le secrétariat) quand le client écrit ou dépose un document. */
export async function notifyTeam(leadId: string, title: string, description: string, actorId: string, externalId?: string) {
  if (!(await isAutomationOn("client.message_task"))) return;
  const lead = await prisma.lead.findUnique({ where: { id: leadId }, select: { ownerId: true } });
  const fallback = await prisma.user.findFirst({ where: { isActive: true, role: { in: ["SECRETARY", "ADMIN", "SUPER_ADMIN"] } }, orderBy: [{ role: "desc" }, { createdAt: "asc" }], select: { id: true } });
  const ownerId = lead?.ownerId ?? fallback?.id;
  if (!ownerId) return;
  await prisma.task.create({ data: { title, description, priority: "HIGH", dueAt: new Date(Date.now() + 4 * 3600_000), leadId, ownerId, creatorId: actorId, ...(externalId ? { externalId } : {}) } }).catch(() => {});
  await recordAutomation("client.message_task", title, `/leads/${leadId}`);
}
