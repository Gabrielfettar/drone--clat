import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/db";
import { auth } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { logAudit } from "@/lib/audit";
import type { Role } from "@prisma/client";

const ROLES: Role[] = ["SUPER_ADMIN", "ADMIN", "SALES", "SECRETARY", "OPERATOR", "VIEW_ONLY", "FIELD"];

type Ctx = { params: Promise<{ id: string }> };

export async function PATCH(req: Request, { params }: Ctx) {
  const { id } = await params;
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const role = session.user.role as Role;
  if (!can(role, "user.write")) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const body = await req.json();
  const target = await prisma.user.findUnique({ where: { id }, select: { role: true } });
  if (!target) return NextResponse.json({ error: "Utilisateur introuvable" }, { status: 404 });
  // Seul un super-administrateur peut modifier un super-administrateur ou en nommer un.
  if (role !== "SUPER_ADMIN" && (target.role === "SUPER_ADMIN" || body.role === "SUPER_ADMIN")) {
    return NextResponse.json({ error: "Réservé au super-administrateur" }, { status: 403 });
  }
  if (body.role !== undefined && !ROLES.includes(body.role)) {
    return NextResponse.json({ error: "Rôle inconnu" }, { status: 400 });
  }
  // On ne se retire pas soi-même ses droits ni son accès (évite de se verrouiller dehors).
  if (id === session.user.id && ((body.role !== undefined && body.role !== target.role) || body.isActive === false)) {
    return NextResponse.json({ error: "Vous ne pouvez pas modifier votre propre rôle ni désactiver votre compte" }, { status: 400 });
  }

  const data: any = {};
  if (body.name !== undefined) data.name = body.name === null ? null : String(body.name).slice(0, 120);
  if (body.title !== undefined) data.title = body.title === null ? null : String(body.title).slice(0, 120);
  if (body.role !== undefined) data.role = body.role;
  if (body.isActive !== undefined) data.isActive = Boolean(body.isActive);
  if (body.password) {
    if (String(body.password).length < 12) {
      return NextResponse.json({ error: "Mot de passe : 12 caractères minimum" }, { status: 400 });
    }
    data.hashedPassword = await bcrypt.hash(String(body.password), 10);
  }

  const user = await prisma.user.update({ where: { id }, data });

  // Le journal garde la trace du changement, jamais l'empreinte du mot de passe.
  const { hashedPassword: _h, ...logged } = data;
  await logAudit({
    userId: session.user.id,
    action: "user.update",
    entityType: "User",
    entityId: id,
    metadata: { ...logged, ...(_h ? { passwordChanged: true } : {}) },
  });

  const { hashedPassword, ...safe } = user as any;
  return NextResponse.json(safe);
}

export async function DELETE(_req: Request, { params }: Ctx) {
  const { id } = await params;
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const role = session.user.role as Role;
  if (!can(role, "user.delete")) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  // Soft-disable instead of hard delete to preserve audit history
  await prisma.user.update({ where: { id }, data: { isActive: false } });

  await logAudit({
    userId: session.user.id,
    action: "user.disable",
    entityType: "User",
    entityId: id,
  });

  return NextResponse.json({ ok: true });
}
