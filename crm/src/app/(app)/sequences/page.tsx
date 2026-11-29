import Link from "next/link";
import { notFound } from "next/navigation";
import { Plus, Inbox, Settings2, Megaphone } from "lucide-react";
import { auth } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { prisma } from "@/lib/db";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import type { Role } from "@prisma/client";

export default async function CampaignsPage() {
  const session = await auth();
  if (!session?.user || !can(session.user.role as Role, "call.log")) notFound();
  const ownerId = session.user.id;

  const [sequences, mailboxes, stats] = await Promise.all([
    prisma.sequence.findMany({ where: { ownerId, status: { not: "ARCHIVED" } }, orderBy: { createdAt: "desc" } }),
    prisma.outreachAccount.count({ where: { ownerId, channel: "EMAIL", active: true } }),
    prisma.sequenceEnrollment.groupBy({ by: ["sequenceId", "status"], where: { ownerId }, _count: true }),
  ]);
  const sentBySequence = new Map(
    await Promise.all(
      sequences.map(async (s) => [s.id, await prisma.outreachMessage.count({ where: { enrollment: { sequenceId: s.id }, channel: "EMAIL", sentAt: { not: null } } })] as const),
    ),
  );
  const responseStats = await prisma.sequenceEnrollment.groupBy({ by: ["sequenceId"], where: { ownerId, messages: { some: { channel: "EMAIL", repliedAt: { not: null }, replyEvidence: "THREAD" } } }, _count: true });
  const stat = (sequenceId: string, status?: string) =>
    stats.filter((s) => s.sequenceId === sequenceId && (!status || s.status === status)).reduce((sum, s) => sum + s._count, 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight">Campagnes email</h1>
          <p className="mt-1 text-sm text-muted-foreground">Campagnes et relances conditionnelles, étapes modifiables après lancement, suivi des ouvertures et des réponses. Arrêt sur réponse sauf parcours explicitement prévu.</p>
        </div>
        <div className="flex gap-2">
          <Button asChild variant="ghost"><Link href="/settings/outreach"><Settings2 className="h-4 w-4" /> Boîtes mail ({mailboxes})</Link></Button>
          <Button asChild variant="outline"><Link href="/inbox"><Inbox className="h-4 w-4" /> Boîte de réception</Link></Button>
          <Button asChild><Link href="/sequences/new"><Plus className="h-4 w-4" /> Nouvelle campagne</Link></Button>
        </div>
      </div>

      {mailboxes === 0 && (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-4 text-sm text-amber-700">
          Étape 1 : <Link href="/settings/outreach" className="underline">connecte au moins une boîte mail</Link> et vérifie-la avec le test d’envoi et de réception.
        </div>
      )}

      {sequences.length === 0 ? (
        <Card><CardContent className="flex flex-col items-center gap-3 py-14 text-center">
          <Megaphone className="h-10 w-10 text-muted-foreground" />
          <p className="font-medium">Aucune campagne</p>
          <Button asChild><Link href="/sequences/new">Créer ma première campagne</Link></Button>
        </CardContent></Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {sequences.map((s) => {
            const enrolled = stat(s.id);
            return (
              <Link key={s.id} href={`/sequences/${s.id}`} className="group rounded-2xl border border-black/5 bg-card/60 p-5 transition-all hover:border-gold-500/30">
                <div className="flex items-start justify-between gap-2">
                  <h3 className="font-medium group-hover:text-gold-600">{s.name}</h3>
                  <div className="flex gap-1">
                    {s.kind === "FOLLOW_UP" && <Badge variant="sky">Suivi après RDV</Badge>}
                    <Badge variant={s.status === "ACTIVE" ? "emerald" : "default"}>{s.kind !== "FOLLOW_UP" && !s.approvedAt ? "À valider" : s.status === "ACTIVE" ? "Active" : "En pause"}</Badge>
                  </div>
                </div>
                <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">{s.description || `${(s.steps as unknown[]).length} étape(s)`}</p>
                <div className="mt-4 grid grid-cols-4 gap-2 text-center">
                  {[["Inscrits", enrolled], ["En cours", stat(s.id, "ACTIVE")], ["Acceptés SMTP", sentBySequence.get(s.id) ?? 0], ["Réponses au fil", responseStats.find((entry) => entry.sequenceId === s.id)?._count ?? 0]].map(([label, value]) => (
                    <div key={label as string} className="rounded-lg bg-black/[0.03] py-2">
                      <p className="font-display text-lg font-semibold">{value}</p>
                      <p className="text-[10px] text-muted-foreground">{label}</p>
                    </div>
                  ))}
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
