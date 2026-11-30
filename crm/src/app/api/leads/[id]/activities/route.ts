import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { auth } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { leadScope } from "@/lib/lead-access";
import type { ActivityType, Role } from "@prisma/client";

// Types qu'un utilisateur peut saisir à la main ; les autres sont écrits par le système.
const MANUAL_TYPES: ActivityType[] = ["NOTE", "CALL", "EMAIL", "MEETING"];

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const role = session.user.role as Role;
  if (!can(role, "lead.update")) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const scope = leadScope(role, session.user.id);
  if (!scope || !(await prisma.lead.findFirst({ where: { id, ...scope }, select: { id: true } }))) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return NextResponse.json({ error: "JSON invalide" }, { status: 400 }); }
  const type = (body?.type ?? "NOTE") as ActivityType;
  const title = typeof body?.title === "string" ? body.title.trim().slice(0, 300) : "";
  const description = typeof body?.description === "string" ? body.description.slice(0, 10_000) : null;
  if (!title || !MANUAL_TYPES.includes(type)) return NextResponse.json({ error: "Invalid" }, { status: 400 });

  const activity = await prisma.activity.create({
    data: { type, title, description, leadId: id, userId: session.user.id },
  });

  return NextResponse.json(activity, { status: 201 });
}
