import { notFound } from "next/navigation";
import { auth } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { voiceSettingsView } from "@/lib/voice";
import { VoiceSettingsForm } from "@/components/voice/voice-settings-form";
import type { Role } from "@prisma/client";

export const dynamic = "force-dynamic";

export default async function TelephoniePage() {
  const session = await auth();
  if (!session?.user || !can(session.user.role as Role, "voice.configure")) notFound();
  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h1 className="font-display text-2xl font-semibold tracking-tight">Téléphonie</h1>
        <p className="mt-1 text-sm text-muted-foreground">Le compte Twilio qui fait fonctionner le bouton « Appeler » et les sessions d’appels du CRM. Il se règle ici, sans toucher à Railway.</p>
      </div>
      <VoiceSettingsForm initial={await voiceSettingsView(session.user.id)} />
    </div>
  );
}
