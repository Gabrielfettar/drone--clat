import Link from "next/link";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { Logo } from "@/components/brand/logo";
import { SignOutButton } from "@/components/field/sign-out-button";
import type { Role } from "@prisma/client";

/** Espace des équipes terrain : pensé pour le téléphone, sans le reste du CRM. */
export default async function FieldLayout({ children }: { children: React.ReactNode }) {
  const session = await auth();
  if (!session?.user) redirect("/login");
  const role = session.user.role as Role;
  if (!can(role, "intervention.self")) redirect("/dashboard");
  return (
    <div className="min-h-screen bg-background">
      <header className="sticky top-0 z-10 border-b border-border bg-card/90 backdrop-blur">
        <div className="mx-auto flex max-w-2xl items-center justify-between gap-3 px-4 py-3">
          <Link href="/mes-chantiers"><Logo size={24} subtitle="Mes chantiers" /></Link>
          <div className="flex items-center gap-3">
            <Link href="/mes-chantiers/process" className="text-xs font-medium text-sky-700">Process</Link>
            {role !== "FIELD" && <Link href="/interventions" className="text-xs text-muted-foreground hover:text-foreground">CRM</Link>}
            <span className="hidden text-xs text-muted-foreground sm:inline">{session.user.name}</span>
            <SignOutButton />
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-2xl px-4 py-5">{children}</main>
    </div>
  );
}
