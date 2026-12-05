import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { apiBody, apiHandler } from "@/lib/api-helpers";
import { requireUser } from "@/lib/session-guard";
import { clientLeadOf } from "@/lib/compliance";
import { CLIENT_CHANNEL, notifyTeam } from "@/lib/client-space";

const body = z.object({ text: z.string().trim().min(2, "Message trop court").max(4000) }).strict();

/** Message du client à l'équipe (question, demande d'intervention, changement de date…). */
export async function POST(req: Request) {
  return apiHandler(async () => {
    const me = await requireUser("space.client");
    const leadId = await clientLeadOf(me.id);
    const { text } = body.parse(await apiBody(req, 16_000));
    const msg = await prisma.activity.create({ data: { type: "NOTE", title: "Message de l'espace client", description: text, leadId, userId: me.id, metadata: { channel: CLIENT_CHANNEL, from: "client" } } });
    await notifyTeam(leadId, "Répondre au message du client (espace client)", text.slice(0, 500), me.id, `client-msg:${msg.id}`);
    return NextResponse.json({ id: msg.id }, { status: 201 });
  });
}
