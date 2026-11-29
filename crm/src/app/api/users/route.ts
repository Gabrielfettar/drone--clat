import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/db";
import { auth } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { logAudit } from "@/lib/audit";
import type { Role } from "@prisma/client";

export async function GET(req: Request) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const role = session.user.role as Role;
  // Liste courte (id, nom) pour choisir le pilote d'un chantier
  if (new URL(req.url).searchParams.get("pilots") && can(role, "intervention.write")) {
    const pilots = await prisma.user.findMany({ where: { isActive: true, role: { not: "VIEW_ONLY" } }, orderBy: { name: "asc" }, select: { id: true, name: true } });
    return NextResponse.json(pilots);
  }
  if (!can(role, "user.read")) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const users = await prisma.user.findMany({
    orderBy: { createdAt: "desc" },
    select: {
      id: true, name: true, email: true, image: true, role: true,
      title: true, isActive: true, lastLoginAt: true, createdAt: true,
    },
  });
  return NextResponse.json({ users });
}

export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const role = session.user.role as Role;
  if (!can(role, "user.write")) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const body = await req.json();
  if (!body.email || !body.password) {
    return NextResponse.json({ error: "Email et mot de passe requis" }, { status: 400 });
  }
  if (String(body.password).length < 8) {
    return NextResponse.json({ error: "Mot de passe min 8 caractères" }, { status: 400 });
  }

  const existing = await prisma.user.findUnique({ where: { email: body.email } });
  if (existing) return NextResponse.json({ error: "Email déjà utilisé" }, { status: 409 });

  const hashed = await bcrypt.hash(body.password, 10);
  const user = await prisma.user.create({
    data: {
      email: body.email,
      name: body.name || null,
      title: body.title || null,
      role: (body.role as Role) || "SALES",
      hashedPassword: hashed,
    },
  });

  await logAudit({
    userId: session.user.id,
    action: "user.create",
    entityType: "User",
    entityId: user.id,
    metadata: { role: user.role },
  });

  const { hashedPassword, ...safe } = user as any;
  return NextResponse.json(safe, { status: 201 });
}
