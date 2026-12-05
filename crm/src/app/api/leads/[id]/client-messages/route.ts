import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { apiBody, apiHandler, ApiError } from "@/lib/api-helpers";
import { requireUser } from "@/lib/session-guard";
import { leadScope } from "@/lib/lead-access";
import { CLIENT_CHANNEL } from "@/lib/client-space";

const body = z.object({ text: z.string().trim().min(1).max(4000) }).strict();

/** Réponse de l'équipe, visible par le client dans son espace. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return apiHandler(async () => {
    const me = await requireUser("lead.update");
    const { id } = await params;
    const scope = leadScope(me.role, me.id);
    if (!scope || !(await prisma.lead.findFirst({ where: { id, ...scope }, select: { id: true } }))) throw new ApiError("Fiche introuvable", 404);
    const { text } = body.parse(await apiBody(req, 16_000));
    const msg = await prisma.activity.create({ data: { type: "NOTE", title: "Réponse dans l'espace client", description: text, leadId: id, userId: me.id, metadata: { channel: CLIENT_CHANNEL, from: "team" } } });
    return NextResponse.json({ id: msg.id }, { status: 201 });
  });
}
