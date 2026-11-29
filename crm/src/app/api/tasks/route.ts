import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { auth } from "@/lib/auth";
import { can } from "@/lib/permissions";
import type { Role, TaskPriority } from "@prisma/client";

export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const role = session.user.role as Role;
  if (!can(role, "task.write")) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const { leadId, dealId, title, description, dueAt, priority, ownerId } = await req.json();
  if (!title) return NextResponse.json({ error: "Invalid" }, { status: 400 });

  const task = await prisma.task.create({
    data: {
      title,
      description: description ?? null,
      leadId: leadId ?? null,
      dealId: dealId ?? null,
      dueAt: dueAt ? new Date(dueAt) : null,
      priority: (priority as TaskPriority) ?? "MEDIUM",
      ownerId: ownerId ?? session.user.id,
      creatorId: session.user.id,
    },
  });

  return NextResponse.json(task, { status: 201 });
}
