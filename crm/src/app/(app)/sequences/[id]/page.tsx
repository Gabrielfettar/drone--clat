import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Mail, Linkedin, Phone } from "lucide-react";
import { auth } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { prisma } from "@/lib/db";
import { senderOptions } from "@/lib/sender-options";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { SequenceEnroll } from "@/components/sequences/sequence-enroll";
import { SequenceControls, SequenceSettings } from "@/components/sequences/sequence-settings";
import { CampaignBuilder } from "@/components/sequences/campaign-builder";
import { CampaignReviewPanel } from "@/components/sequences/campaign-review";
import { campaignPresentationSchema, defaultCampaignPresentation } from "@/lib/campaign-email";
import { campaignReview } from "@/lib/campaign-review";
import { campaignEmailStats } from "@/lib/campaign-stats";
import { CampaignStats } from "@/components/sequences/campaign-stats";
import { formatDateTime } from "@/components/mailboxes/status";
import type { SequenceStep } from "@/lib/outreach";
import type { Role } from "@prisma/client";

const ENROLLMENT_META: Record<string, { label: string; variant: "default" | "emerald" | "gold" | "rose" | "sky" | "outline" }> = {
  ACTIVE: { label: "En cours", variant: "sky" },
  PAUSED: { label: "En pause", variant: "default" },
  COMPLETED: { label: "Terminé", variant: "outline" },
  REPLIED: { label: "A répondu", variant: "emerald" },
  OPTED_OUT: { label: "Désinscrit", variant: "rose" },
  BOUNCED: { label: "Parcours arrêté — non-livraison ou ancien incident", variant: "rose" },
  REJECTED: { label: "Envoi refusé par le SMTP", variant: "rose" },
  ERROR: { label: "Arrêt après erreurs techniques", variant: "rose" },
};
const MESSAGE_STATUS: Record<string, string> = { PENDING: "En préparation", SENT: "Accepté SMTP — livraison inconnue", DELIVERED: "Livraison signalée par DSN", REPLIED: "Réponse reçue", BOUNCED: "Non-livraison signalée par DSN", FAILED: "Échec technique ou non classé", REJECTED: "Refus SMTP", SKIPPED: "Étape ignorée" };

export default async function CampaignDetailPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ new?: string }> }) {
  const session = await auth();
  if (!session?.user || !can(session.user.role as Role, "call.log")) notFound();
  const [{ id }, sp] = await Promise.all([params, searchParams]);

  const sequence = await prisma.sequence.findFirst({
    where: { id, ownerId: session.user.id },
    include: {
      enrollments: {
        orderBy: { updatedAt: "desc" },
        take: 300,
        include: {
          lead: { select: { id: true, firstName: true, lastName: true, companyName: true, email: true } },
          messages: { orderBy: { createdAt: "desc" }, select: { id: true, subject: true, status: true, error: true, recipientEmail: true, sentAt: true, trackingEnabled: true, openedAt: true, openCandidateAt: true, automatedOpenAt: true, deliveredAt: true, bouncedAt: true, deferredAt: true, repliedAt: true, replyEvidence: true, stepIndex: true, channel: true } },
        },
      },
    },
  });
  if (!sequence) notFound();

  const [senders, byStatus, emailStats] = await Promise.all([
    senderOptions(session.user.id),
    prisma.sequenceEnrollment.groupBy({ by: ["status"], where: { sequenceId: id }, _count: true }),
    campaignEmailStats(id),
  ]);
  const count = (s: string) => byStatus.find((b) => b.status === s)?._count ?? 0;
  const enrolled = byStatus.reduce((s, b) => s + b._count, 0);
  const steps = sequence.steps as unknown as SequenceStep[];
  const review = sequence.kind === "FOLLOW_UP" ? null : await campaignReview(sequence);
  const visual = campaignPresentationSchema.safeParse(sequence.presentation);
  const presentation = visual.success ? visual.data : { ...defaultCampaignPresentation, style: "plain" as const };

  return (
    <div className="space-y-6">
      <Link href="/sequences" className="inline-flex items-center gap-2 text-xs text-muted-foreground hover:text-foreground"><ArrowLeft className="h-3.5 w-3.5" /> Campagnes</Link>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="font-display text-2xl font-semibold tracking-tight">{sequence.name}</h1>
            <Badge variant={sequence.status === "ACTIVE" ? "emerald" : "default"}>{review && !review.valid ? "À tester et valider" : sequence.status === "ACTIVE" ? "Active" : "En pause"}</Badge>
          </div>
          <p className="mt-1 text-sm text-muted-foreground">{sequence.description || "—"}</p>
        </div>
        <SequenceControls id={sequence.id} status={sequence.status} needsReview={Boolean(review && !review.valid)} />
      </div>

      <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {[
          ["Inscrits", enrolled],
          ["En cours", count("ACTIVE")],
          ["En pause", count("PAUSED")],
          ["Parcours terminés", count("COMPLETED")],
          ["Désinscrits", count("OPTED_OUT")],
        ].map(([label, value]) => (
          <div key={label as string} className="rounded-xl border border-black/5 bg-black/[0.02] p-3">
            <p className="text-[10px] uppercase tracking-wider text-muted-foreground">{label}</p>
            <p className="mt-0.5 font-display text-xl font-semibold">{value}</p>
          </div>
        ))}
      </div>

      <CampaignStats stats={emailStats} />
      <Card>
        <CardHeader><CardTitle className="text-sm">Performance par étape</CardTitle></CardHeader>
        <CardContent className="space-y-3">{steps.map((step, index) => {
          const stats = emailStats.perStep.find((s) => s.stepIndex === index);
          return <div key={step.id} className="rounded-xl border p-3"><div className="flex flex-wrap justify-between gap-3 text-sm"><span>{index + 1}. {step.subject || step.channel}</span><span className="text-xs text-muted-foreground">{step.channel === "EMAIL" ? `${stats?.accepted ?? 0} acceptés SMTP · ${stats?.opened ?? 0} signaux filtrés / ${stats?.tracked ?? 0} suivis (${stats?.rate == null ? "taux non mesuré" : `${stats.rate} % indicatifs`})` : "Tâche manuelle — pas de statistiques de livraison email"}</span></div>{stats?.rate != null && <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-black/5"><div className="h-full bg-emerald-500" style={{ width: `${stats.rate}%` }} /></div>}</div>;
        })}</CardContent>
      </Card>
      {review && <CampaignReviewPanel key={sequence.updatedAt.toISOString()} id={sequence.id} manualHash={!review.needsEmailTest ? review.hash : undefined} steps={steps.flatMap((step, index) => step.channel === "EMAIL" ? [{ index, subject: step.subject ?? "" }] : [])} accounts={review.accounts.map(({ id, name }) => ({ id, name }))} />}
      <SequenceEnroll sequenceId={sequence.id} highlight={sp.new === "1"} />

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle className="text-sm">Étapes</CardTitle></CardHeader>
          <CardContent className="space-y-2">
            {steps.map((step, i) => (
              <div key={step.id} className="rounded-lg border border-black/5 px-3 py-2 text-sm">
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2 font-medium">
                    {step.channel === "EMAIL" ? <Mail className="h-3.5 w-3.5" /> : step.channel === "CALL" ? <Phone className="h-3.5 w-3.5" /> : <Linkedin className="h-3.5 w-3.5" />}
                    {i + 1}. {step.channel === "EMAIL" ? step.subject || "Relance dans le même fil" : step.channel === "CALL" ? "Appel (tâche créée)" : "Message LinkedIn (tâche manuelle)"}
                  </span>
                  {i < steps.length - 1 && <Badge variant="outline" className="text-[10px]">puis +{Math.round(step.delayHours / 24)} j</Badge>}
                </div>
                <p className="mt-1 text-xs font-medium text-sky-700">{step.condition === "REPLIED" ? "Si le prospect a répondu" : "Si aucune réponse"}</p>
                <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">{step.body}</p>
              </div>
            ))}
          </CardContent>
        </Card>
        <SequenceSettings sequence={sequence} senders={senders} />
      </div>

      <details className="rounded-xl border bg-card p-5" open={sequence.status === "PAUSED"}>
        <summary className="cursor-pointer font-medium">Modifier la campagne et ajouter des étapes ({steps.length}/20)</summary>
        <div className="mt-5"><CampaignBuilder senders={senders} sequence={{ id: sequence.id, name: sequence.name, description: sequence.description, steps, senderAccountIds: sequence.senderAccountIds, accountId: sequence.accountId, dailyLimit: sequence.dailyLimit, status: sequence.status, startAt: sequence.startAt?.toISOString() ?? null, updatedAt: sequence.updatedAt.toISOString(), enrolled, presentation }} /></div>
      </details>

      <Card>
        <CardHeader><CardTitle className="text-sm">Prospects inscrits ({enrolled})</CardTitle></CardHeader>
        <CardContent className="divide-y divide-black/5">
          {sequence.enrollments.length === 0 && <p className="py-4 text-sm text-muted-foreground">Aucun prospect inscrit pour l’instant.</p>}
          {sequence.enrollments.map((e) => {
            const meta = ENROLLMENT_META[e.status] ?? { label: e.status, variant: "default" as const };
            const last = e.messages[0];
            return (
              <div key={e.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                <div className="min-w-0">
                  <Link href={`/leads/${e.lead.id}`} className="font-medium hover:text-gold-600">{e.lead.firstName} {e.lead.lastName}</Link>
                  <p className="truncate text-xs text-muted-foreground">{[e.lead.companyName, e.lead.email].filter(Boolean).join(" · ")}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                  {last?.status === "FAILED" && <span className="max-w-xs truncate text-rose-700" title={last.error ?? ""}>Erreur : {last.error}</span>}
                  {e.messages.some((m) => m.trackingEnabled && m.openCandidateAt) && <Badge variant="sky">Ouverture indicative</Badge>}
                  {e.messages.some((m) => m.automatedOpenAt) && <Badge variant="outline">Proxy / automatisation détecté</Badge>}
                  {e.messages.some((m) => m.replyEvidence === "THREAD") && <Badge variant="emerald">Réponse au fil</Badge>}
                  {e.messages.some((m) => m.bouncedAt) && <Badge variant="rose">Non-livraison signalée</Badge>}
                  {last?.sentAt && <span>Dernier envoi : étape {last.stepIndex + 1}, {formatDateTime(last.sentAt)}</span>}
                  {e.status === "ACTIVE" && <span>Prochaine étape {Math.min(e.currentStep + 1, steps.length)}/{steps.length} : {formatDateTime(e.scheduledAt)}</span>}
                  <Badge variant={meta.variant}>{meta.label}</Badge>
                </div>
                <details className="w-full text-xs"><summary className="cursor-pointer text-muted-foreground">Historique des étapes ({e.messages.length})</summary><div className="mt-2 space-y-2">{e.messages.map((m) => <div key={m.id} className="rounded-lg bg-black/[0.02] p-2"><span className="font-medium">Étape {m.stepIndex + 1} · {m.subject || m.channel} · {m.channel === "EMAIL" ? MESSAGE_STATUS[m.status] ?? m.status : m.status === "SENT" ? "Tâche créée" : MESSAGE_STATUS[m.status] ?? m.status}</span><p className="text-muted-foreground">{m.recipientEmail && `Destinataire : ${m.recipientEmail} · `}{m.sentAt && `${m.channel === "EMAIL" ? "Acceptation SMTP" : "Tâche créée"} : ${formatDateTime(m.sentAt)} · `}{m.openCandidateAt && `Signal d’ouverture indicatif : ${formatDateTime(m.openCandidateAt)} · `}{m.automatedOpenAt && `Signal proxy/robot : ${formatDateTime(m.automatedOpenAt)} · `}{m.openedAt && !m.openCandidateAt && !m.automatedOpenAt && `Signal non classé / historique : ${formatDateTime(m.openedAt)} · `}{m.deliveredAt && `Avis de livraison : ${formatDateTime(m.deliveredAt)} · `}{m.bouncedAt && `Avis de non-livraison : ${formatDateTime(m.bouncedAt)} · `}{m.deferredAt && `Retard signalé : ${formatDateTime(m.deferredAt)} · `}{m.repliedAt && `Réponse (${m.replyEvidence === "THREAD" ? "fil identifié" : m.replyEvidence === "OPT_OUT" ? "désinscription" : "adresse / historique"}) : ${formatDateTime(m.repliedAt)}`}{m.error && ` ${m.error}`}</p></div>)}</div></details>
              </div>
            );
          })}
        </CardContent>
      </Card>
    </div>
  );
}
