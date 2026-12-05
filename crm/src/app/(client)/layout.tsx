import Link from "next/link";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { Logo } from "@/components/brand/logo";
import { SignOutButton } from "@/components/field/sign-out-button";
import { ClientNav } from "@/components/client/client-nav";
import { clientMessages } from "@/lib/client-space";
import { homeFor } from "@/lib/spaces";

export const dynamic = "force-dynamic";

/** Espace client : pensé pour le téléphone, sans rien du CRM. */
export default async function ClientLayout({ children }: { children: React.ReactNode }) {
  const session = await auth();
  if (!session?.user) redirect("/login");
  if (session.user.role !== "CLIENT") redirect(homeFor(session.user.role));
  const me = await prisma.user.findUnique({ where: { id: session.user.id }, select: { clientLeadId: true } });
  const last = me?.clientLeadId ? (await clientMessages(me.clientLeadId).catch(() => [])).at(-1) : undefined;
  return (
    <div className="min-h-screen bg-background">
      <header className="sticky top-0 z-10 border-b border-border bg-card/90 backdrop-blur">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-3 px-4 py-3">
          <Link href="/espace-client"><Logo size={24} subtitle="Espace client" /></Link>
          <div className="flex items-center gap-2">
            <span className="hidden text-xs text-muted-foreground sm:inline">{session.user.name}</span>
            <SignOutButton />
          </div>
        </div>
        <ClientNav unread={last?.from === "team"} />
      </header>
      <main className="mx-auto max-w-3xl px-4 py-6">
        {me?.clientLeadId ? children : <p className="rounded-xl border border-black/5 bg-card p-6 text-sm text-muted-foreground">Votre accès n’est pas encore relié à votre dossier. Contactez Drone Éclat.</p>}
      </main>
    </div>
  );
}
