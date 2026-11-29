import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Megaphone, Send, MailOpen, MessageSquare, CalendarCheck2, Target, Mail } from "lucide-react";
import { prisma } from "@/lib/db";
import { auth } from "@/lib/auth";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { KpiCard } from "@/components/dashboard/kpi-card";
import { CAMPAIGN_STATUS_META } from "@/lib/constants";
import { formatPercent, fromNow } from "@/lib/utils";

export default async function CampaignDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await auth();

  let campaign: any = null;
  try {
    campaign = await prisma.campaign.findUnique({
      where: { id },
      include: {
        owner: { select: { name: true, image: true } },
        members: {
          take: 50,
          orderBy: { sentAt: "desc" },
          include: {
            lead: { select: { id: true, firstName: true, lastName: true, specialty: true, email: true } },
          },
        },
        _count: { select: { members: true } },
      },
    });
  } catch {
    /* db not ready */
  }

  if (!campaign) notFound();

  const meta = CAMPAIGN_STATUS_META[campaign.status as keyof typeof CAMPAIGN_STATUS_META];
  const openRate = campaign.sentCount ? (campaign.openCount / campaign.sentCount) * 100 : 0;
  const replyRate = campaign.sentCount ? (campaign.replyCount / campaign.sentCount) * 100 : 0;

  return (
    <div className="space-y-6">
      <Link href="/sequences" className="inline-flex items-center gap-2 text-xs text-muted-foreground hover:text-foreground">
        <ArrowLeft className="h-3.5 w-3.5" /> Retour aux campagnes
      </Link>

      <div className="rounded-2xl border border-black/5 bg-gradient-to-br from-muted/60 via-muted/40 to-transparent p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Megaphone className="h-5 w-5 text-gold-500" />
              <h1 className="font-display text-2xl font-semibold tracking-tight">{campaign.name}</h1>
              <span className={`rounded-md px-2 py-0.5 text-[11px] font-medium ${meta?.color}`}>{meta?.label}</span>
            </div>
            <p className="mt-1 text-sm text-muted-foreground">
              Canal: {campaign.channel} · {campaign.targetSpecialty ?? "Tous secteurs"} · {campaign.targetRegion ?? "Toutes régions"}
            </p>
            {campaign.description && (
              <p className="mt-3 max-w-2xl text-sm text-foreground/80">{campaign.description}</p>
            )}
          </div>
          <div className="text-right text-xs text-muted-foreground">
            <p>Créée {fromNow(campaign.createdAt)}</p>
            <p>Maj {fromNow(campaign.updatedAt)}</p>
            {campaign.startedAt && <p>Démarrée {fromNow(campaign.startedAt)}</p>}
          </div>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard icon={Send} label="Envoyés" value={campaign.sentCount} format="compact" />
        <KpiCard icon={MailOpen} label="Open rate" value={formatPercent(openRate)} accent="sky" />
        <KpiCard icon={MessageSquare} label="Reply rate" value={formatPercent(replyRate)} accent="gold" />
        <KpiCard icon={CalendarCheck2} label="Meetings" value={campaign.meetingsBooked} accent="emerald" />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle className="text-sm flex items-center gap-2"><Mail className="h-4 w-4" /> Contenu</CardTitle></CardHeader>
          <CardContent>
            <div className="space-y-3">
              <div>
                <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Sujet</p>
                <p className="mt-0.5 text-sm">{campaign.subject ?? "—"}</p>
              </div>
              <div>
                <p className="text-[10px] uppercase tracking-wider text-muted-foreground">From</p>
                <p className="mt-0.5 text-sm">{campaign.fromName} &lt;{campaign.fromEmail}&gt;</p>
              </div>
              <div>
                <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Body</p>
                <pre className="mt-1 whitespace-pre-wrap rounded-lg border border-black/5 bg-black/[0.02] p-3 text-sm text-foreground/85">
{campaign.body ?? "—"}
                </pre>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle className="text-sm flex items-center gap-2"><Target className="h-4 w-4" /> Audience ({campaign._count.members})</CardTitle></CardHeader>
          <CardContent>
            {campaign.members.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">Pas encore de membres dans cette campagne.</p>
            ) : (
              <div className="space-y-1.5">
                {campaign.members.map((m: any) => (
                  <Link key={m.id} href={`/leads/${m.lead.id}`} className="flex items-center justify-between rounded-md border border-black/5 bg-black/[0.02] p-2.5 text-sm hover:bg-black/[0.04]">
                    <div className="min-w-0">
                      <p className="truncate font-medium">{m.lead.firstName} {m.lead.lastName}</p>
                      <p className="truncate text-[11px] text-muted-foreground">{m.lead.specialty ?? "—"} · {m.lead.email ?? "—"}</p>
                    </div>
                    <span className="rounded-md bg-black/[0.04] px-2 py-0.5 text-[10px]">{m.status}</span>
                  </Link>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
