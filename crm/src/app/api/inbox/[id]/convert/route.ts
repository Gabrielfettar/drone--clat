import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { can } from "@/lib/permissions";
import type { Role } from "@prisma/client";
import { convertMessageToLead } from "@/lib/lead-ingest";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Turns one inbox email into a qualified prospect (lead + deal + task + audit draft). */
export async function POST(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });
  if (!can(session.user.role as Role, "lead.create")) return NextResponse.json({ error: "Interdit" }, { status: 403 });
  const { id } = await params;
  const result = await convertMessageToLead(id);
  if ("error" in result) return NextResponse.json(result, { status: 404 });
  return NextResponse.json(result);
}
