import { prisma } from "@/lib/db";
import { auth } from "@/lib/auth";
import { clientMessages } from "@/lib/client-space";
import { ClientThread } from "@/components/client/client-thread";

/** Fil de messages avec l'équipe Drone Éclat. */
export default async function ClientMessagesPage() {
  const session = await auth();
  const me = await prisma.user.findUnique({ where: { id: session!.user.id }, select: { clientLeadId: true } });
  const messages = await clientMessages(me!.clientLeadId!);
  return (
    <div className="space-y-4">
      <div>
        <h1 className="font-display text-2xl font-semibold tracking-tight">Messages</h1>
        <p className="text-sm text-muted-foreground">Nous répondons dans la journée.</p>
      </div>
      <div className="rounded-2xl border border-black/5 bg-card p-4">
        <ClientThread side="client" endpoint="/api/client/messages" messages={messages.map((m) => ({ ...m, author: m.from === "team" ? (m.author?.split(" ")[0] ?? null) : "Vous", at: m.at.toISOString() }))} placeholder="Votre message à l'équipe" />
      </div>
    </div>
  );
}
