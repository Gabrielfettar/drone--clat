"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { CheckCircle2, Loader2, Play, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { InterventionStatus } from "@prisma/client";

/** Actions de l'équipe sur place : démarrer, terminer, compte rendu et liens photos. */
export function FieldActions({ id, status, initial }: { id: string; status: InterventionStatus; initial: { fieldReport: string; beforePhotosUrl: string; afterPhotosUrl: string } }) {
  const router = useRouter();
  const [v, setV] = React.useState(initial);
  const [busy, setBusy] = React.useState<string | null>(null);
  const closed = ["INVOICED", "PAID", "CANCELED"].includes(status);

  const send = async (key: string, extra: { status?: "IN_PROGRESS" | "DONE" } = {}) => {
    setBusy(key);
    const res = await fetch(`/api/my/interventions/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...v, ...extra }) });
    const json = await res.json().catch(() => ({}));
    setBusy(null);
    if (!res.ok) return toast.error(json.error ?? "Enregistrement impossible", json.issues ? { description: json.issues.join(" · ") } : undefined);
    toast.success(extra.status === "IN_PROGRESS" ? "Chantier démarré" : extra.status === "DONE" ? "Chantier terminé, merci !" : "Enregistré");
    router.refresh();
  };

  if (closed) return null;
  return (
    <div className="space-y-4">
      {(status === "SCHEDULED" || status === "TO_SCHEDULE" || status === "WEATHER_HOLD") && (
        <Button className="h-12 w-full text-base" onClick={() => send("start", { status: "IN_PROGRESS" })} disabled={busy !== null}>
          {busy === "start" ? <Loader2 className="h-5 w-5 animate-spin" /> : <Play className="h-5 w-5" />} Je démarre le chantier
        </Button>
      )}
      <div className="space-y-3 rounded-xl border border-black/5 bg-card p-4">
        <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Compte rendu</p>
        <Textarea rows={4} value={v.fieldReport} onChange={(e) => setV({ ...v, fieldReport: e.target.value })} placeholder="Ce qui a été fait, produit utilisé, surface réelle, problème rencontré, à revoir…" />
        <div className="space-y-1"><Label className="text-xs">Photos avant (lien Google Drive, Photos…)</Label><Input value={v.beforePhotosUrl} onChange={(e) => setV({ ...v, beforePhotosUrl: e.target.value })} placeholder="https://…" /></div>
        <div className="space-y-1"><Label className="text-xs">Photos après</Label><Input value={v.afterPhotosUrl} onChange={(e) => setV({ ...v, afterPhotosUrl: e.target.value })} placeholder="https://…" /></div>
        <Button variant="outline" className="w-full" onClick={() => send("save")} disabled={busy !== null}>
          {busy === "save" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} Enregistrer
        </Button>
      </div>
      {status !== "DONE" && (
        <Button className="h-12 w-full bg-emerald-600 text-base hover:bg-emerald-700" onClick={() => { if (window.confirm("Marquer le chantier comme terminé ?")) send("done", { status: "DONE" }); }} disabled={busy !== null}>
          {busy === "done" ? <Loader2 className="h-5 w-5 animate-spin" /> : <CheckCircle2 className="h-5 w-5" />} Chantier terminé
        </Button>
      )}
    </div>
  );
}
