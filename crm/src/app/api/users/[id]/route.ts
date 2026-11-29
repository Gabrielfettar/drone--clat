import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/db";
import { auth } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { logAudit } from "@/lib/audit";
import type { Role } from "@prisma/client";

type Ctx = { params: Promise<{ id: string }> };

export async function PATCH(req: Request, { params }: Ctx) {
  const { id } = await params;
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const role = session.user.role as Role;
  if (!can(role, "user.write")) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const body = await req.json();
  const data: any = {};
  if (body.name !== undefined) data.name = body.name;
  if (body.title !== undefined) data.title = body.title;
  if (body.role !== undefined) data.role = body.role;
  if (body.isActive !== undefined) data.isActive = body.isActive;
  if (body.password) {
    if (String(body.password).length < 8) {
      return NextResponse.json({ error: "Mot de passe min 8 caractères" }, { status: 400 });
    }
    data.hashedPassword = await bcrypt.hash(body.password, 10);
  }

  const user = await prisma.user.update({ where: { id }, data });

  await logAudit({
    userId: session.user.id,
    action: "user.update",
    entityType: "User",
    entityId: id,
    metadata: data,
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
