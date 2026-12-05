import { auth } from "@/lib/auth";
import { can, type Permission } from "@/lib/permissions";
import { ApiError } from "@/lib/api-helpers";
import type { Role } from "@prisma/client";

/** Session obligatoire, et permission si demandée (erreurs prêtes pour apiHandler). */
export async function requireUser(permission?: Permission) {
  const session = await auth();
  if (!session?.user) throw new ApiError("Connexion requise", 401);
  const role = session.user.role as Role;
  if (permission && !can(role, permission)) throw new ApiError("Accès refusé", 403);
  return { id: session.user.id, role, name: session.user.name ?? null };
}
