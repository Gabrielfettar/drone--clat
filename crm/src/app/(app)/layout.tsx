import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { Sidebar } from "@/components/layout/sidebar";
import { Topbar } from "@/components/layout/topbar";
import { NewLeadCelebration } from "@/components/leads/new-lead-celebration";
import { VoiceProvider } from "@/components/voice/voice-provider";
import { can } from "@/lib/permissions";
import { defaultCallerId, voiceConfigured } from "@/lib/voice";
import type { Role } from "@prisma/client";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const session = await auth();
  if (!session?.user) redirect("/login");

  const user = {
    name: session.user.name,
    email: session.user.email,
    image: session.user.image,
    role: session.user.role as Role,
  };

  // Téléphone intégré : actif si Twilio est réglé et que le rôle peut appeler
  const voice = voiceConfigured() && Boolean(defaultCallerId()) && can(user.role, "call.log");

  return (
    <VoiceProvider enabled={voice}>
    <div className="flex min-h-screen">
      <Sidebar role={user.role} />
      <div className="flex flex-1 flex-col min-w-0">
        <Topbar user={user} />
        <main className="flex-1 overflow-x-hidden">
          <div className="container max-w-[1400px] py-6">{children}</div>
          <NewLeadCelebration />
        </main>
      </div>
    </div>
    </VoiceProvider>
  );
}
