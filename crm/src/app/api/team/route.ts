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

async function admin() {
  const session = await auth();
  if (!session?.user) throw new ApiError("Connexion requise", 401);
  if (!can(session.user.role as Role, "team.manage")) throw new ApiError("Accès refusé", 403);
  return session.user;
}

/** Profils terrain (pilotes, équipes, prestataires). */
export async function GET() {
  return apiHandler(async () => {
    await admin();
    const team = await prisma.user.findMany({ where: { role: { in: ["FIELD", "OPERATOR"] } }, orderBy: [{ isActive: "desc" }, { name: "asc" }], select: TEAM_SELECT });
    return NextResponse.json(team);
  });
}

/** Création d'un profil par un administrateur, avec son accès (email + mot de passe). */
export async function POST(req: Request) {
  return apiHandler(async () => {
    const me = await admin();
    const input = teamMemberInput.parse(await apiBody(req));
    if (!input.password) throw new ApiError("Mot de passe requis pour créer l'accès");
    if (await prisma.user.findUnique({ where: { email: input.email } })) throw new ApiError("Cet email a déjà un compte", 409);
    const geo = input.baseCity ? await geocodeFr({ city: input.baseCity }) : null;
    const user = await prisma.user.create({
      data: {
        ...(teamMemberData(input) as Prisma.UserCreateInput),
        email: input.email,
        hashedPassword: await bcrypt.hash(input.password, 10),
        baseLat: geo?.lat ?? null, baseLng: geo?.lng ?? null,
      },
      select: TEAM_SELECT,
    });
    await logAudit({ userId: me.id, action: "team.create", entityType: "User", entityId: user.id, metadata: { role: user.role, contractor: user.isContractor } });
    return NextResponse.json(user, { status: 201 });
  });
}
