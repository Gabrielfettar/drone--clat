import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { prisma } from "@/lib/db";
import { apiBody, apiHandler, ApiError } from "@/lib/api-helpers";
import { leadScope } from "@/lib/lead-access";
import { createQuoteFromLead } from "@/lib/quotes";
import type { Role } from "@prisma/client";

export const runtime = "nodejs";

/** Crée un brouillon de devis prérempli depuis une fiche prospect. */
export async function POST(req: Request) {
  return apiHandler(async () => {
    const session = await auth();
    if (!session?.user) throw new ApiError("Non autorisé", 401);
    const role = session.user.role as Role;
    if (!can(role, "quote.write")) throw new ApiError("Interdit", 403);
    const body = await apiBody(req);
    const leadId = typeof body?.leadId === "string" ? body.leadId : "";
    const scope = leadScope(role, session.user.id);
    if (!leadId || !scope || !(await prisma.lead.findFirst({ where: { id: leadId, ...scope }, select: { id: true } }))) throw new ApiError("Prospect introuvable", 404);
    const quote = await createQuoteFromLead(leadId, session.user.id);
    if (!quote) throw new ApiError("Prospect introuvable", 404);
    return NextResponse.json({ id: quote.id, number: quote.number }, { status: 201 });
  });
}
