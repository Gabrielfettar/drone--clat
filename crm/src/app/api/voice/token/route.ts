import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { defaultCallerId, voiceConfigured, voiceToken } from "@/lib/voice";
import type { Role } from "@prisma/client";

export const dynamic = "force-dynamic";

/** Jeton du casque navigateur pour appeler depuis le CRM. */
export async function GET() {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Connexion requise" }, { status: 401 });
  if (!can(session.user.role as Role, "call.log")) return NextResponse.json({ error: "Accès refusé" }, { status: 403 });
  if (!voiceConfigured()) return NextResponse.json({ error: "Téléphonie non configurée : ajoutez TWILIO_ACCOUNT_SID et TWILIO_AUTH_TOKEN dans Railway.", configured: false }, { status: 503 });
  if (!defaultCallerId()) return NextResponse.json({ error: "Numéro affiché manquant : ajoutez TWILIO_CALLER_ID (format +33…) dans Railway.", configured: false }, { status: 503 });
  try {
    return NextResponse.json({ token: await voiceToken(session.user.id), configured: true });
  } catch (e) {
    console.error("[voice] token", e instanceof Error ? e.message : e);
    return NextResponse.json({ error: "Twilio a refusé la connexion : vérifiez TWILIO_ACCOUNT_SID et TWILIO_AUTH_TOKEN.", configured: false }, { status: 502 });
  }
}
