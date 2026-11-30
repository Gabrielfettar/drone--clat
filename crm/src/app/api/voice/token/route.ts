import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { callerIdFor, TwilioError, voiceSettings, voiceToken } from "@/lib/voice";
import type { Role } from "@prisma/client";

export const dynamic = "force-dynamic";

/** Jeton du casque navigateur pour appeler depuis le CRM. */
export async function GET() {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Connexion requise" }, { status: 401 });
  if (!can(session.user.role as Role, "call.log")) return NextResponse.json({ error: "Accès refusé" }, { status: 403 });
  const settings = await voiceSettings();
  if (!settings) return NextResponse.json({ error: "Téléphonie non réglée : ajoute le compte Twilio dans Réglages → Téléphonie.", configured: false }, { status: 503 });
  if (!(await callerIdFor(session.user.id, settings))) return NextResponse.json({ error: "Numéro affiché manquant : choisis-le dans Réglages → Téléphonie.", configured: false }, { status: 503 });
  try {
    return NextResponse.json({ token: await voiceToken(session.user.id, settings), configured: true });
  } catch (e) {
    console.error("[voice] token", e instanceof Error ? e.message : e);
    return NextResponse.json({ error: e instanceof TwilioError ? e.message : "Twilio a refusé la connexion : vérifie le compte dans Réglages → Téléphonie.", configured: false }, { status: 502 });
  }
}
