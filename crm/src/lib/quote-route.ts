import { auth } from "@/lib/auth";
import { can, type Permission } from "@/lib/permissions";
import { prisma } from "@/lib/db";
import { ApiError } from "@/lib/api-helpers";
import { quoteScope } from "@/lib/quotes";
import type { Role } from "@prisma/client";

/** Session + permission + devis dans le périmètre de l'utilisateur, sinon erreur propre. */
export async function loadQuoteForUser(id: string, permission: Permission) {
  const session = await auth();
  if (!session?.user) throw new ApiError("Non autorisé", 401);
  const role = session.user.role as Role;
  if (!can(role, permission)) throw new ApiError("Interdit", 403);
  const quote = await prisma.quote.findFirst({ where: { id, ...quoteScope(role, session.user.id) }, include: { lines: { orderBy: { position: "asc" } } } });
  if (!quote) throw new ApiError("Devis introuvable", 404);
  return { quote, userId: session.user.id, role };
}
