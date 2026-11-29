"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2, Pause, Play, Save, Zap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SenderPicker } from "@/components/sequences/sender-picker";
import type { SenderOption } from "@/lib/sender-options";

const toLocalInput = (d: Date | string | null) => {
  if (!d) return "";
  const date = new Date(d);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
};

export function SequenceControls({ id, status, needsReview = false }: { id: string; status: string; needsReview?: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = React.useState<null | "toggle" | "run">(null);
  const toggle = async () => {
    setBusy("toggle");
    const res = await fetch(`/api/sequences/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ status: status === "ACTIVE" ? "PAUSED" : "ACTIVE" }) });
    setBusy(null);
    if (!res.ok) return toast.error("Action impossible");
    toast.success(status === "ACTIVE" ? "Campagne en pause" : "Campagne relancée");
    router.refresh();
  };
  const run = async () => {
    setBusy("run");
    const res = await fetch(`/api/sequences/${id}/run`, { method: "POST" });
    const json = await res.json().catch(() => ({}));
    setBusy(null);
    if (!res.ok) return toast.error(json.error ?? "Exécution impossible");
    toast.success(json.processed ? `${json.processed} prospect(s) traité(s)` : "Rien à envoyer pour le moment (délais, quotas ou date de début)");
    router.refresh();
  };
  const remove = async () => {
    if (!window.confirm("Supprimer cette campagne ? Les prochains envois seront arrêtés. L’historique sera conservé par archivage. Un envoi déjà en cours peut encore aboutir.")) return;
    setBusy("toggle");
    try {
      const res = await fetch(`/api/sequences/${id}`, { method: "DELETE" });
      if (!res.ok) return toast.error("Suppression impossible");
      toast.success("Campagne supprimée et archivée");
      router.push("/sequences");
      router.refresh();
    } catch {
      toast.error("Connexion impossible");
    } finally {
      setBusy(null);
    }
  };
  return (
    <div className="flex flex-wrap gap-2">
      <Button variant="outline" onClick={toggle} disabled={busy !== null || (needsReview && status !== "ACTIVE")}>
        {busy === "toggle" ? <Loader2 className="h-4 w-4 animate-spin" /> : status === "ACTIVE" ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
        {status === "ACTIVE" ? "Mettre en pause" : "Reprendre"}
      </Button>
      <Button onClick={run} disabled={busy !== null || status !== "ACTIVE" || needsReview} title="Envoie tout de suite les emails dont l’heure est arrivée">
        {busy === "run" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Zap className="h-4 w-4" />} Envoyer maintenant
      </Button>
      <Button variant="outline" className="text-rose-700" disabled={busy !== null} onClick={remove}>Supprimer la campagne</Button>
    </div>
  );
}

export function SequenceSettings({ sequence, senders }: {
  sequence: { id: string; dailyLimit: number | null; startAt: Date | string | null; senderAccountIds: string[]; accountId: string | null };
  senders: SenderOption[];
}) {
  const router = useRouter();
  const [senderIds, setSenderIds] = React.useState(sequence.senderAccountIds.length ? sequence.senderAccountIds : sequence.accountId ? [sequence.accountId] : []);
  const [dailyLimit, setDailyLimit] = React.useState(sequence.dailyLimit ?? 50);
  const [startAt, setStartAt] = React.useState(toLocalInput(sequence.startAt));
  const [saving, setSaving] = React.useState(false);

  const save = async () => {
    setSaving(true);
    const res = await fetch(`/api/sequences/${sequence.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ senderAccountIds: senderIds, dailyLimit, startAt: startAt ? new Date(startAt).toISOString() : null }),
    });
    setSaving(false);
    if (!res.ok) return toast.error("Enregistrement impossible");
    toast.success("Paramètres d’envoi enregistrés");
    router.refresh();
  };

  return (
    <Card>
      <CardHeader><CardTitle className="text-sm">Boîtes d’envoi et rythme</CardTitle></CardHeader>
      <CardContent className="space-y-3">
        <SenderPicker options={senders} value={senderIds} onChange={setSenderIds} />
        <p className="text-xs text-muted-foreground">Envois espacés par boîte entre 8 h 30 et 18 h, du lundi au vendredi (heure de Paris). Le quota est un plafond : aucun rattrapage en rafale si vous lancez la campagne tard. « Envoyer maintenant » respecte aussi cet espacement.</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5"><Label className="text-xs">Max d’emails / jour</Label><Input type="number" min={1} max={2000} value={dailyLimit} onChange={(e) => setDailyLimit(Number(e.target.value))} /></div>
          <div className="space-y-1.5"><Label className="text-xs">Début des envois</Label><Input type="datetime-local" value={startAt} onChange={(e) => setStartAt(e.target.value)} /></div>
        </div>
        <Button size="sm" onClick={save} disabled={saving}>{saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />} Enregistrer</Button>
      </CardContent>
    </Card>
  );
}
