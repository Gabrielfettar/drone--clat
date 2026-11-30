import { CallButton } from "@/components/voice/call-button";
import Link from "next/link";
import { Phone, PhoneCall, CheckCircle2, XCircle, Voicemail, CalendarClock } from "lucide-react";
import { prisma } from "@/lib/db";
import { auth } from "@/lib/auth";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { CALL_OUTCOME_META } from "@/lib/constants";
import { fromNow, initialsOf } from "@/lib/utils";
import { KpiCard } from "@/components/dashboard/kpi-card";

export default async function CallsPage() {
  await auth();

  const [total, calls, outcomes] = await Promise.all([
    prisma.call.count().catch(() => 0),
    prisma.call.findMany({
      orderBy: { createdAt: "desc" },
      take: 100,
      include: {
        lead: { select: { id: true, firstName: true, lastName: true, phone: true, specialty: true } },
        user: { select: { name: true, image: true } },
      },
    }).catch(() => []),
    prisma.call.groupBy({
      by: ["outcome"],
      _count: { outcome: true },
    }).catch(() => []),
  ]);

  const outcomeCounts = Object.fromEntries(
    outcomes.map((o) => [o.outcome, o._count.outcome])
  ) as Record<string, number>;

  const connected =
    (outcomeCounts.CONNECTED || 0) +
    (outcomeCounts.INTERESTED || 0) +
    (outcomeCounts.MEETING_BOOKED || 0);
  const meetings = outcomeCounts.MEETING_BOOKED || 0;
  const voicemails = outcomeCounts.VOICEMAIL || 0;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-semibold tracking-tight">Appels</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Appels loggués dans le CRM et appels Flunter importés automatiquement (résumé, transcription, enregistrement)
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard icon={PhoneCall} label="Total appels" value={total} hint="Cette période" />
        <KpiCard icon={CheckCircle2} label="Connectés" value={connected} hint={total ? `${Math.round((connected / total) * 100)}% taux` : "—"} accent="emerald" />
        <KpiCard icon={CalendarClock} label="Meetings bookés" value={meetings} hint="Conversion finale" accent="gold" />
        <KpiCard icon={Voicemail} label="Voicemails" value={voicemails} accent="violet" />
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm">Logs récents</CardTitle>
        </CardHeader>
        <CardContent>
          {calls.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 text-center">
              <Phone className="mb-3 h-10 w-10 text-muted-foreground" />
              <p className="font-medium">Aucun appel encore logué</p>
              <p className="mt-1 max-w-sm text-sm text-muted-foreground">
                Ouvre un lead et clique sur "Logger appel" pour démarrer ton activité commerciale.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-black/5">
              {calls.map((c) => {
                const meta = CALL_OUTCOME_META[c.outcome as keyof typeof CALL_OUTCOME_META];
                const isPositive = ["CONNECTED", "INTERESTED", "MEETING_BOOKED"].includes(c.outcome);
                return (
                  <div key={c.id} className="flex items-start gap-3 py-3">
                    <div className={`mt-0.5 rounded-md p-1.5 ring-1 ${isPositive ? "bg-emerald-500/10 ring-emerald-500/20" : "bg-black/[0.03] ring-black/5"}`}>
                      {isPositive ? <CheckCircle2 className={`h-4 w-4 ${meta?.color}`} /> : <XCircle className={`h-4 w-4 ${meta?.color}`} />}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          {c.lead && (
                            <Link href={`/leads/${c.lead.id}`} className="text-sm font-medium hover:text-gold-600">
                              {c.lead.firstName} {c.lead.lastName}
                            </Link>
                          )}
                          <p className="text-xs text-muted-foreground">
                            {meta?.label} · {c.duration}s
                            {c.lead?.specialty ? ` · ${c.lead.specialty}` : ""}
                            {c.lead?.phone ? ` · ${c.lead.phone}` : ""}
                          </p>
                        </div>
                        <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
                          <Avatar className="h-5 w-5">
                            {c.user?.image && <AvatarImage src={c.user.image} />}
                            <AvatarFallback className="text-[9px] bg-secondary">{initialsOf(c.user?.name)}</AvatarFallback>
                          </Avatar>
                          <span>{fromNow(c.createdAt)}</span>
                          {c.lead?.phone && <CallButton size="icon" variant="ghost" label="Rappeler" target={{ leadId: c.lead.id, name: `${c.lead.firstName ?? ""} ${c.lead.lastName ?? ""}`.trim(), phone: c.lead.phone }} />}
                        </div>
                      </div>
                      {c.notes && (
                        <p className="mt-1 line-clamp-2 text-sm text-foreground/85">{c.notes}</p>
                      )}
                      {c.summary && <p className="mt-1 line-clamp-3 text-xs text-muted-foreground whitespace-pre-wrap">{c.summary}</p>}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
