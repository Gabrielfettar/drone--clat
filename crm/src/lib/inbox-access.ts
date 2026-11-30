import type { Prisma } from "@prisma/client";

/**
 * Qui voit quels e-mails : ses propres boîtes, plus les boîtes d'équipe marquées « partagées »
 * (ex. contact@drone-eclat.fr), que tous les utilisateurs de la messagerie lisent et utilisent.
 */
export function inboxAccountWhere(userId: string): Prisma.OutreachAccountWhereInput {
  return { OR: [{ ownerId: userId }, { shared: true, kind: "TEAM" }] };
}

export function inboxMessageWhere(userId: string): Prisma.InboxMessageWhereInput {
  return { OR: [{ ownerId: userId }, { account: { shared: true, kind: "TEAM" } }] };
}

/** Une boîte ne peut être partagée que si c'est une boîte d'équipe (jamais une boîte de prospection). */
export const sharedFlag = (kind: string | undefined, shared: boolean | undefined) => kind === "TEAM" && shared === true;
