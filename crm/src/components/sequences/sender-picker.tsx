"use client";

import Link from "next/link";
import { Checkbox } from "@/components/ui/checkbox";
import { ConnectionBadge } from "@/components/mailboxes/status";
import type { SenderOption } from "@/lib/sender-options";

export function SenderPicker({ options, value, onChange }: { options: SenderOption[]; value: string[]; onChange: (ids: string[]) => void }) {
  const usable = options.filter((o) => o.active);
  if (!usable.length) {
    return (
      <div className="rounded-lg border border-amber-500/30 bg-amber-500/5 p-3 text-sm text-amber-700">
        Aucune boîte mail active. <Link href="/settings/outreach" className="underline">Connecte une boîte mail</Link> pour pouvoir envoyer cette campagne.
      </div>
    );
  }
  const toggle = (id: string) => onChange(value.includes(id) ? value.filter((v) => v !== id) : [...value, id]);
  const capacity = usable.filter((o) => value.includes(o.id)).reduce((s, o) => s + o.quota, 0);
  return (
    <div className="space-y-2">
      {usable.map((o) => (
        <label key={o.id} className="flex cursor-pointer flex-wrap items-center gap-3 rounded-lg border border-black/5 px-3 py-2 text-sm hover:bg-black/[0.03]">
          <Checkbox checked={value.includes(o.id)} onCheckedChange={() => toggle(o.id)} />
          <span className="min-w-0 flex-1 truncate">
            <span className="font-medium">{o.fromAddress}</span>
            {o.name !== o.fromAddress && <span className="text-muted-foreground"> · {o.name}</span>}
          </span>
          <ConnectionBadge label="Envoi" status={o.smtpStatus} error={o.smtpError} />
          <span className="text-[11px] text-muted-foreground" title={o.phase}>{o.quota}/jour aujourd’hui</span>
        </label>
      ))}
      <p className="text-xs text-muted-foreground">
        {value.length
          ? `${value.length} boîte(s) sélectionnée(s) — les envois tournent entre elles, capacité ≈ ${capacity} emails/jour.`
          : "Sélectionne au moins une boîte d’envoi."}
        {usable.some((o) => value.includes(o.id) && o.smtpStatus !== "OK") && " ⚠️ Une boîte sélectionnée n’est pas encore testée ou est en erreur."}
        {value.length > 0 && capacity === 0 && " Les boîtes sélectionnées sont en warm-up : les inscriptions partiront automatiquement dès la fin de la semaine 1."}
      </p>
    </div>
  );
}
