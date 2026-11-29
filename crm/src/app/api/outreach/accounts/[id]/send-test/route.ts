import { NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { prisma } from "@/lib/db";
import { sendTestEmail } from "@/lib/mailbox-checks";
import type { Role } from "@prisma/client";

export const maxDuration = 60;

const schema = z.object({ to: z.string().trim().email().optional().or(z.literal("")) });

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!can(session.user.role as Role, "call.log")) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const parsed = schema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ error: "Adresse email invalide" }, { status: 400 });
  const { id } = await params;
  const account = await prisma.outreachAccount.findFirst({ where: { id, ownerId: session.user.id } });
  if (!account) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json(await sendTestEmail(account, parsed.data.to || undefined));
}
