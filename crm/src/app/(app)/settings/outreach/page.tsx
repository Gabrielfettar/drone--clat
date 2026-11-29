import Link from "next/link";
import { notFound } from "next/navigation";
import { auth } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { prisma } from "@/lib/db";
import { publicAccount } from "@/lib/mailbox";
import { mailboxInsights } from "@/lib/mailbox-insights";
import { Button } from "@/components/ui/button";
import { MailboxManager } from "@/components/mailboxes/mailbox-manager";
import type { MailboxDTO } from "@/components/mailboxes/mailbox-form";
import type { Role } from "@prisma/client";

export default async function MailboxesPage() {
  const session = await auth();
  if (!session?.user || !can(session.user.role as Role, "call.log")) notFound();
  const accounts = await prisma.outreachAccount.findMany({
    where: { ownerId: session.user.id, channel: "EMAIL" },
    orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }],
  });
  const { insights, network } = await mailboxInsights(accounts);

  return (
    <div className="max-w-4xl space-y-6">
      <div className="flex items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight">Boîtes mail</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Connecte tes boîtes d’envoi (SMTP) et de réception (IMAP), puis vérifie qu’elles fonctionnent avec un vrai email de test.
          </p>
        </div>
        <div className="flex gap-2">
          <Button asChild variant="outline"><Link href="/inbox">Boîte de réception</Link></Button>
          <Button asChild variant="outline"><Link href="/sequences">Campagnes</Link></Button>
        </div>
      </div>
      <MailboxManager
        initialAccounts={accounts.map(publicAccount) as unknown as MailboxDTO[]}
        initialInsights={insights}
        initialNetwork={network}
        userEmail={session.user.email ?? ""}
      />
    </div>
  );
}
