import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { prisma } from "@/lib/db";
import { findLinkedInForLead } from "@/lib/linkedin";
import type { Role } from "@prisma/client";

export const maxDuration = 60;

export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const role = session.user.role as Role;
  const { id } = await params;
  const lead = await prisma.lead.findFirst({ where: { id, ...(role === "SALES" ? { ownerId: session.user.id } : {}) }, select: { id: true } });
  if (!lead) return NextResponse.json({ error: "Prospect introuvable" }, { status: 404 });
  if (!can(role, "lead.update")) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  try {
    const r = await findLinkedInForLead(lead.id, { resetQuota: true });
    if (r.blocked) return NextResponse.json({ error: "Quota de recherche du jour épuisé — réessaie demain." }, { status: 429 });
    return NextResponse.json(r.url ? { url: r.url } : { url: null, message: "Aucun profil LinkedIn correspondant trouvé." });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Recherche impossible" }, { status: 502 });
  }
}
