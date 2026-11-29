import { Flame, Network, ShieldCheck, ShieldAlert } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatDateTime } from "@/components/mailboxes/status";
import type { MailboxInsight, NetworkInsight } from "@/lib/mailbox-insights";

const TONE = {
  ok: "border-emerald-500/20 bg-emerald-500/5",
  warming: "border-sky-500/20 bg-sky-500/5",
  warning: "border-amber-500/30 bg-amber-500/5",
  blocked: "border-rose-500/30 bg-rose-500/5",
} as const;

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-lg bg-black/[0.03] px-3 py-2" title={hint}>
      <p className="text-[10px] uppercase tracking-wider text-muted-foreground">{label}</p>
      <p className="mt-0.5 text-sm font-semibold">{value}</p>
    </div>
  );
}

export function WarmupPanel({ insight, warmupMode, dailyQuota }: { insight: MailboxInsight; warmupMode: boolean; dailyQuota: number }) {
  const { plan, health } = insight;
  const total = health.inbox + health.spam + health.missing;
  const placement = health.inboxRate != null ? `${Math.round(health.inboxRate * 100)} %` : total ? `${total} mesure(s)` : "—";
  return (
    <div className={cn("space-y-3 rounded-xl border p-3", TONE[plan.tone])}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-2 text-sm font-medium">
          <Flame className="h-4 w-4 text-gold-500" /> {plan.phase}
          {warmupMode && <span className="text-xs font-normal text-muted-foreground">· jour {insight.warmupDay + 1}</span>}
        </p>
        {plan.startsOn && <span className="text-xs text-muted-foreground">Prospection à partir du {formatDateTime(plan.startsOn)}</span>}
      </div>
      <p className="text-xs text-muted-foreground">{plan.detail}</p>
      <div className="grid gap-2 sm:grid-cols-4">
        <Stat label="Prospection aujourd’hui" value={`${insight.campaignSentToday} / ${plan.limit}`} hint={`Objectif une fois la boîte chaude : ${dailyQuota}/jour`} />
        <Stat
          label="Warm-up aujourd’hui"
          value={insight.inWarmupNetwork ? `${insight.warmupSentToday} / ${insight.warmupTargetToday}` : warmupMode ? "En attente" : "Désactivé"}
          hint="Emails échangés avec les autres boîtes du réseau, étalés entre 8 h et 20 h"
        />
        <Stat label="Arrivée en boîte de réception" value={placement} hint="Part des emails de warm-up reçus en boîte de réception (14 derniers jours)" />
        <Stat label="Sortis du spam" value={String(health.spam)} hint="Emails de warm-up arrivés en spam puis déplacés en boîte de réception (14 jours)" />
      </div>
      {warmupMode && !insight.inWarmupNetwork && (
        <p className="text-xs text-amber-700">Cette boîte n’échange pas encore d’emails de warm-up : il faut au moins 2 boîtes avec warm-up actif, réception IMAP configurée et envoi non en erreur.</p>
      )}
    </div>
  );
}

export function NetworkPanel({ network }: { network: NetworkInsight }) {
  const Icon = network.advice.tone === "ok" ? ShieldCheck : ShieldAlert;
  return (
    <div className={cn("space-y-3 rounded-xl border p-4", network.advice.tone === "ok" ? TONE.ok : TONE.warning)}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-2 text-sm font-medium"><Network className="h-4 w-4" /> Réseau de warm-up : {network.mailboxes} boîte(s) · {network.domains} domaine(s)</p>
        <span className="text-xs text-muted-foreground">Cycle automatique toutes les 10 min · dernier passage : {formatDateTime(network.lastRunAt)}</span>
      </div>
      <p className="flex items-start gap-2 text-xs text-muted-foreground"><Icon className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {network.advice.text}</p>
      <p className="text-xs">
        Capacité de prospection aujourd’hui : <strong>{network.capacityToday}</strong> emails · objectif une fois toutes les boîtes chaudes : <strong>{network.capacityTarget}</strong> emails/jour.
      </p>
    </div>
  );
}
