import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { auth } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { apiBody, apiHandler, ApiError } from "@/lib/api-helpers";
import { listTwilioNumbers, normalizeE164, TwilioError, voiceSettings, voiceSettingsView } from "@/lib/voice";
import type { Role } from "@prisma/client";

export const dynamic = "force-dynamic";

const input = z.object({ callerId: z.string().trim().max(32).nullable() }).strict();

/** Numéro affiché quand la personne connectée appelle (vide = numéro de l'entreprise). */
export async function PUT(req: Request) {
  return apiHandler(async () => {
    const session = await auth();
    if (!session?.user) throw new ApiError("Connexion requise", 401);
    if (!can(session.user.role as Role, "call.log")) throw new ApiError("Accès refusé", 403);
    const b = input.parse(await apiBody(req));
    const callerId = normalizeE164(b.callerId);
    if (b.callerId && !callerId) throw new ApiError("Numéro invalide (format +33…).", 422);
    if (callerId) {
      const s = await voiceSettings();
      if (!s) throw new ApiError("Ajoute d'abord le compte Twilio.", 422);
      try {
        if (!(await listTwilioNumbers(s)).some((n) => n.number === callerId)) throw new ApiError("Ce numéro n'est pas sur le compte Twilio : il doit y être acheté ou vérifié.", 422);
      } catch (e) {
        if (e instanceof TwilioError) throw new ApiError(e.message, 502);
        throw e;
      }
    }
    await prisma.user.update({ where: { id: session.user.id }, data: { voiceCallerId: callerId } });
    return NextResponse.json(await voiceSettingsView(session.user.id));
  });
}
