import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { auth } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { logAudit } from "@/lib/audit";
import { TaskPriority, TaskStatus, type Role } from "@prisma/client";

/** Un commercial ne touche qu'à ses tâches ; les autres rôles autorisés gèrent toutes les tâches. */
const taskScope = (role: Role, userId: string) => (role === "SALES" ? { ownerId: userId } : {});

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const role = session.user.role as Role;
  if (!can(role, "task.write")) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  if (!(await prisma.task.findFirst({ where: { id, ...taskScope(role, session.user.id) }, select: { id: true } }))) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  let body: Record<string, any>;
  try { body = await req.json(); } catch { return NextResponse.json({ error: "JSON invalide" }, { status: 400 }); }
  const updates: any = {};
  if (body.status) {
    if (!Object.values(TaskStatus).includes(body.status)) return NextResponse.json({ error: "Statut invalide" }, { status: 400 });
    updates.status = body.status as TaskStatus;
    updates.completedAt = body.status === "DONE" ? new Date() : null;
  }
  if (body.title !== undefined) {
    if (typeof body.title !== "string" || !body.title.trim()) return NextResponse.json({ error: "Titre requis" }, { status: 400 });
    updates.title = body.title.trim().slice(0, 300);
  }
  if (body.description !== undefined) updates.description = body.description === null ? null : String(body.description).slice(0, 10_000);
  if (body.dueAt !== undefined) {
    const d = body.dueAt ? new Date(body.dueAt) : null;
    if (d && Number.isNaN(d.getTime())) return NextResponse.json({ error: "Date invalide" }, { status: 400 });
    updates.dueAt = d;
  }
  if (body.priority !== undefined) {
    if (!Object.values(TaskPriority).includes(body.priority)) return NextResponse.json({ error: "Priorité invalide" }, { status: 400 });
    updates.priority = body.priority;
  }

  const task = await prisma.task.update({ where: { id }, data: updates });
  return NextResponse.json(task);
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const role = session.user.role as Role;
  if (!can(role, "task.write")) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  if (!(await prisma.task.findFirst({ where: { id, ...taskScope(role, session.user.id) }, select: { id: true } }))) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  await prisma.task.delete({ where: { id } });
  await logAudit({ userId: session.user.id, action: "task.delete", entityType: "Task", entityId: id });
  return NextResponse.json({ ok: true });
}
