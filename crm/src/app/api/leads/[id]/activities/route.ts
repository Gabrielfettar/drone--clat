import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { auth } from "@/lib/auth";
import type { ActivityType } from "@prisma/client";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { type, title, description } = await req.json();
  if (!title) return NextResponse.json({ error: "Invalid" }, { status: 400 });

  const activity = await prisma.activity.create({
    data: {
      type: (type as ActivityType) ?? "NOTE",
      title,
      description: description ?? null,
      leadId: id,
      userId: session.user.id,
    },
  });

  return NextResponse.json(activity, { status: 201 });
}
