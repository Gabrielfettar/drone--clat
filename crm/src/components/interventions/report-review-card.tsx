"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, Download, FileText, Loader2, Mail, MessageSquare, Settings2, Star } from "lucide-react";
import { toast } from "sonner";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

type Props = {
  id: string;
  done: boolean;
  canWrite: boolean;
  canSettings: boolean;
  email: string | null;
  phone: string | null;
  reviewUrl: string | null;
  smsText: string | null;
  reportSentAt: string | null;
  reviewRequestedAt: string | null;
  missing: string[]; // éléments utiles au rapport encore vides
};

const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" }) : null);

export function ReportReviewCard(p: Props) {
  const router = useRouter();
  const [busy, setBusy] = React.useState<string | null>(null);

  async function act(action: "send-report" | "send-review" | "sms-review", ok: string) {
    setBusy(action);
    try {
      const res = await fetch(`/api/interventions/${p.id}/report`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action }) });
      const json = await res.json().catch(() => null);
      if (!res.ok) throw new Error(json?.error ?? "Erreur");
      toast.success(ok);
      router.refresh();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  const steps = [
    { label: "Chantier réalisé", done: p.done, hint: p.done ? null : "Passez le chantier à « réalisé »." },
    { label: "Rapport envoyé", done: !!p.reportSentAt, hint: when(p.reportSentAt) },
    { label: "Avis demandé", done: !!p.reviewRequestedAt, hint: when(p.reviewRequestedAt) },
  ];

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-sm"><FileText className="h-4 w-4 text-gold-500" /> Rapport et avis client</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        <ol className="space-y-2">
          {steps.map((s, k) => (
            <li key={s.label} className="flex items-center gap-2.5">
              <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold ${s.done ? "bg-emerald-600 text-white" : "bg-muted text-muted-foreground"}`}>{s.done ? <Check className="h-3.5 w-3.5" /> : k + 1}</span>
              <span className="min-w-0"><span className="block font-medium">{s.label}</span>{s.hint && <span className="block text-xs text-muted-foreground">{s.hint}</span>}</span>
            </li>
          ))}
        </ol>

        {p.missing.length > 0 && (
          <p className="rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-900">Pour un rapport complet, il manque : {p.missing.join(", ")}.</p>
        )}

        <div className="grid gap-2">
          <Button asChild variant="outline" size="sm"><a href={`/api/interventions/${p.id}/report`} target="_blank" rel="noreferrer"><Download className="h-3.5 w-3.5" /> Voir le rapport (PDF)</a></Button>
          {p.canWrite && (
            <Button size="sm" disabled={!p.done || !p.email || !!busy} onClick={() => act("send-report", `Rapport envoyé à ${p.email}`)}>
              {busy === "send-report" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Mail className="h-3.5 w-3.5" />} {p.reportSentAt ? "Renvoyer le rapport" : "Envoyer le rapport au client"}
            </Button>
          )}
          {p.canWrite && p.reviewUrl && (
            <div className="grid grid-cols-2 gap-2">
              <Button size="sm" variant="secondary" disabled={!p.done || !p.email || !!busy} onClick={() => act("send-review", `Demande d'avis envoyée à ${p.email}`)}>
                {busy === "send-review" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Star className="h-3.5 w-3.5" />} Avis par e-mail
              </Button>
              <Button asChild size="sm" variant="secondary" className={!p.done || !p.phone ? "pointer-events-none opacity-50" : ""}>
                <a href={p.phone && p.smsText ? `sms:${p.phone.replace(/\s/g, "")}?&body=${encodeURIComponent(p.smsText)}` : undefined} onClick={() => { if (p.done && p.phone) void act("sms-review", "Demande d'avis notée (SMS)"); }}>
                  <MessageSquare className="h-3.5 w-3.5" /> Avis par SMS
                </a>
              </Button>
            </div>
          )}
        </div>

        <p className="text-xs text-muted-foreground">
          {!p.email && (p.reviewUrl ? "Pas d’e-mail sur la fiche du client : seul le SMS est possible. " : "Pas d’e-mail sur la fiche du client : ajoutez-le pour envoyer le rapport. ")}
          {p.reviewUrl ? "Le rapport contient le lien pour laisser un avis Google." : "Le lien d’avis Google n’est pas encore réglé : le rapport part sans demande d’avis."}
          {p.canSettings && <> <Link href="/settings/avis" className="inline-flex items-center gap-1 text-sky-700"><Settings2 className="h-3 w-3" /> Lien d’avis Google</Link></>}
        </p>
      </CardContent>
    </Card>
  );
}
