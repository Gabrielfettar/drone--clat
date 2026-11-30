import { NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { logAudit } from "@/lib/audit";
import { apiBody, apiHandler, ApiError } from "@/lib/api-helpers";
import { checkTwilioAccount, deleteVoiceSettings, isAccountSid, isAuthToken, listTwilioNumbers, normalizeE164, saveVoiceSettings, TwilioError, voiceSettings, voiceSettingsView } from "@/lib/voice";
import type { Role } from "@prisma/client";

export const dynamic = "force-dynamic";

const input = z.object({
  accountSid: z.string().trim().max(64),
  authToken: z.string().trim().max(64).optional().nullable(), // vide = garder le jeton déjà enregistré
  callerId: z.string().trim().max(32).optional().nullable(),
}).strict();

async function user() {
  const session = await auth();
  if (!session?.user) throw new ApiError("Connexion requise", 401);
  if (!can(session.user.role as Role, "voice.configure")) throw new ApiError("Accès refusé", 403);
  return session.user;
}

/** Compte Twilio du téléphone intégré, tel qu'affiché dans Réglages → Téléphonie (jamais le jeton). */
export async function GET() {
  return apiHandler(async () => NextResponse.json(await voiceSettingsView((await user()).id)));
}

/** Enregistre le compte Twilio après vérification auprès de Twilio. */
export async function PUT(req: Request) {
  return apiHandler(async () => {
    const me = await user();
    const b = input.parse(await apiBody(req));
    if (!isAccountSid(b.accountSid)) throw new ApiError("Identifiant de compte invalide : il commence par AC et fait 34 caractères (Account SID, sur la page d'accueil de la console Twilio).", 422);
    const current = await voiceSettings();
    const authToken = b.authToken || (current?.accountSid === b.accountSid ? current.authToken : "");
    if (!authToken) throw new ApiError("Jeton requis (Auth Token, sur la page d'accueil de la console Twilio).", 422);
    if (b.authToken && !isAuthToken(b.authToken)) throw new ApiError("Jeton invalide : l'Auth Token fait 32 caractères (chiffres et lettres de a à f).", 422);
    const creds = { accountSid: b.accountSid, authToken };
    try {
      const account = await checkTwilioAccount(creds);
      if (account.status && account.status !== "active") throw new ApiError(`Ce compte Twilio n'est pas actif (état : ${account.status}).`, 422);
      const numbers = await listTwilioNumbers(creds);
      let callerId = normalizeE164(b.callerId);
      if (b.callerId && !callerId) throw new ApiError("Numéro affiché invalide (format +33…).", 422);
      if (callerId && !numbers.some((n) => n.number === callerId)) throw new ApiError("Ce numéro n'appartient pas à ce compte Twilio : choisis un numéro acheté ou vérifié dans la liste.", 422);
      // Sans choix : on garde le numéro actuel s'il est sur ce compte, sinon le premier numéro du compte
      if (!callerId) callerId = numbers.find((n) => n.number === current?.callerId)?.number ?? numbers[0]?.number ?? null;
      await saveVoiceSettings({ ...creds, callerId }, me.name ?? me.email ?? null);
      await logAudit({ userId: me.id, action: "voice.settings.update", entityType: "integration", entityId: "twilio-account", metadata: { accountSid: b.accountSid, callerId, tokenChanged: Boolean(b.authToken) } });
      return NextResponse.json(await voiceSettingsView(me.id));
    } catch (e) {
      if (e instanceof TwilioError) throw new ApiError(e.message, e.status === 0 ? 502 : 422);
      throw e;
    }
  });
}

/** Retire le compte saisi dans le CRM (les variables d'environnement reprennent la main s'il y en a). */
export async function DELETE() {
  return apiHandler(async () => {
    const me = await user();
    await deleteVoiceSettings();
    await logAudit({ userId: me.id, action: "voice.settings.delete", entityType: "integration", entityId: "twilio-account" });
    return NextResponse.json(await voiceSettingsView(me.id));
  });
}
