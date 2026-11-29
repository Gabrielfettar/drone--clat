import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { auth } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { senderOptions } from "@/lib/sender-options";
import { CampaignBuilder } from "@/components/sequences/campaign-builder";
import type { Role } from "@prisma/client";

export default async function NewCampaignPage() {
  const session = await auth();
  if (!session?.user || !can(session.user.role as Role, "call.log")) notFound();
  const senders = await senderOptions(session.user.id);
  return (
    <div className="max-w-3xl space-y-6">
      <Link href="/sequences" className="inline-flex items-center gap-2 text-xs text-muted-foreground hover:text-foreground"><ArrowLeft className="h-3.5 w-3.5" /> Campagnes</Link>
      <div>
        <h1 className="font-display text-2xl font-semibold tracking-tight">Nouvelle campagne email</h1>
        <p className="mt-1 text-sm text-muted-foreground">Boîtes d’envoi, messages et relances — puis sélection des prospects.</p>
      </div>
      <CampaignBuilder senders={senders} />
    </div>
  );
}
