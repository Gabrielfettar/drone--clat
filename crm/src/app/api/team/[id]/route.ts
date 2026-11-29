import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/db";
import { auth } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { logAudit } from "@/lib/audit";
import { geocodeFr } from "@/lib/geo";
import { apiBody, apiHandler, ApiError } from "@/lib/api-helpers";
import { TEAM_SELECT, teamMemberData, teamMemberInput } from "@/lib/team";
import type { Prisma, Role } from "@prisma/client";

/** Modification d'un profil terrain : coordonnées, prestataire, compétences, accès. */
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return apiHandler(async () => {
    const session = await auth();
    if (!session?.user) throw new ApiError("Connexion requise", 401);
    if (!can(session.user.role as Role, "team.manage")) throw new ApiError("Accès refusé", 403);
    const { id } = await params;
    const before = await prisma.user.findUnique({ where: { id }, select: { role: true, email: true, baseCity: true } });
    if (!before || !["FIELD", "OPERATOR"].includes(before.role)) throw new ApiError("Profil introuvable", 404);
    const input = teamMemberInput.partial().parse(await apiBody(req));
    if (input.email && input.email !== before.email && (await prisma.user.findUnique({ where: { email: input.email } }))) throw new ApiError("Cet email a déjà un compte", 409);
    const data = teamMemberData(input) as Prisma.UserUpdateInput;
    if (input.password) data.hashedPassword = await bcrypt.hash(input.password, 10);
    if (input.baseCity !== undefined && input.baseCity !== before.baseCity) {
      const geo = input.baseCity ? await geocodeFr({ city: input.baseCity }) : null;
      data.baseLat = geo?.lat ?? null; data.baseLng = geo?.lng ?? null;
    }
    const user = await prisma.user.update({ where: { id }, data, select: TEAM_SELECT });
    await logAudit({ userId: session.user.id, action: "team.update", entityType: "User", entityId: id, metadata: { fields: Object.keys(input).filter((k) => k !== "password"), password: Boolean(input.password) } });
    return NextResponse.json(user);
  });
}
