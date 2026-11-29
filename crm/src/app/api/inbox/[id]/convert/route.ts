import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { convertMessageToLead } from "@/lib/lead-ingest";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Turns one inbox email into a qualified prospect (lead + deal + task + audit draft). */
export async function POST(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });
  const { id } = await params;
  const result = await convertMessageToLead(id);
  if ("error" in result) return NextResponse.json(result, { status: 404 });
  return NextResponse.json(result);
}
