"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ExternalLink, FileUp, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { MeetingInsights } from "@/lib/meeting-notes-core";

const toLocalInput = (d: Date) => {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

/** Bouton « Importer un compte rendu » : notes copiées depuis Wispr Flow (ou tapées), rangées sur la fiche. */
export function ImportMeetingNotesButton({ leadId }: { leadId: string }) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [source, setSource] = React.useState<"WISPR" | "MANUEL">("WISPR");
  const [url, setUrl] = React.useState("");
  const [title, setTitle] = React.useState("");
  const [when, setWhen] = React.useState(() => toLocalInput(new Date()));
  const [notes, setNotes] = React.useState("");
  const [transcript, setTranscript] = React.useState("");
  const [createTasks, setCreateTasks] = React.useState(true);

  const submit = async () => {
    setSaving(true);
    const res = await fetch(`/api/leads/${leadId}/meeting-notes`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        source, notes, createTasks,
        url: url.trim() || undefined,
        title: title.trim() || undefined,
        transcript: transcript.trim() || undefined,
        startsAt: when ? new Date(when).toISOString() : undefined,
      }),
    });
    const json = await res.json().catch(() => ({}));
    setSaving(false);
    if (!res.ok) { toast.error(json.error ?? "Import impossible"); return; }
    toast.success(`Compte rendu rangé${json.tasks ? `, ${json.tasks} tâche${json.tasks > 1 ? "s" : ""} créée${json.tasks > 1 ? "s" : ""}` : ""}`);
    setOpen(false);
    setNotes(""); setTranscript(""); setUrl(""); setTitle("");
    router.refresh();
  };

  return (
    <>
      <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={() => setOpen(true)}>
        <FileUp className="h-3.5 w-3.5" /> Compte rendu
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Importer un compte rendu de rendez-vous</DialogTitle>
            <DialogDescription>
              Dans Wispr Flow, ouvrez la réunion, copiez les notes et collez-les ici. Le CRM en tire les besoins, objections, budget, délai et prochaines étapes, et range tout sur la fiche.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="flex gap-2">
              {(["WISPR", "MANUEL"] as const).map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setSource(s)}
                  className={`rounded-full border px-3 py-1 text-xs ${source === s ? "border-gold-500 bg-gold-500/10 text-gold-700" : "border-black/10 text-muted-foreground"}`}
                >
                  {s === "WISPR" ? "Wispr Flow" : "Notes à la main"}
                </button>
              ))}
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label className="text-xs">Date du rendez-vous</Label>
                <Input type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Titre (facultatif)</Label>
                <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Visite toiture, appel découverte…" />
              </div>
            </div>
            {source === "WISPR" && (
              <div className="space-y-1">
                <Label className="text-xs">Lien de partage Wispr Flow (facultatif)</Label>
                <Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://notes.wisprflow.ai/shared/…" />
              </div>
            )}
            <div className="space-y-1">
              <Label className="text-xs">Notes du rendez-vous</Label>
              <Textarea rows={10} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Collez ici le résumé et les notes…" />
            </div>
            <details className="text-xs">
              <summary className="cursor-pointer text-muted-foreground">Ajouter la transcription complète (facultatif)</summary>
              <Textarea className="mt-2" rows={6} value={transcript} onChange={(e) => setTranscript(e.target.value)} />
            </details>
            <label className="flex items-center gap-2 text-xs">
              <input type="checkbox" checked={createTasks} onChange={(e) => setCreateTasks(e.target.checked)} />
              Créer une tâche pour chaque prochaine étape
            </label>
            <div className="flex justify-end">
              <Button onClick={submit} disabled={saving || notes.trim().length < 10}>
                {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileUp className="h-4 w-4" />} Ranger sur la fiche
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

const TEMP: Record<string, { label: string; cls: string }> = {
  CHAUD: { label: "Chaud", cls: "bg-rose-500/10 text-rose-700" },
  TIEDE: { label: "Tiède", cls: "bg-amber-500/10 text-amber-700" },
  FROID: { label: "Froid", cls: "bg-sky-500/10 text-sky-700" },
};

function List({ title, items }: { title: string; items?: string[] }) {
  if (!items?.length) return null;
  return (
    <div>
      <p className="font-medium text-foreground/80">{title}</p>
      <ul className="ml-4 list-disc text-foreground/80">{items.map((i, k) => <li key={k}>{i}</li>)}</ul>
    </div>
  );
}

/** Données structurées d'un compte rendu, affichées sous le rendez-vous. */
export function MeetingInsightsView({ insights, url, sourceLabel }: { insights: MeetingInsights; url?: string | null; sourceLabel: string }) {
  const temp = insights.temperature ? TEMP[insights.temperature] : null;
  const facts = [
    insights.budget && (/^budget/i.test(insights.budget) ? insights.budget : `Budget : ${insights.budget}`),
    insights.timeline && (/^d[ée]lai/i.test(insights.timeline) ? insights.timeline : `Délai : ${insights.timeline}`),
    insights.decisionMaker && `Décideur : ${insights.decisionMaker}`,
    insights.facts?.surfaceM2 && `Surface citée : ${insights.facts.surfaceM2} m²`,
  ].filter(Boolean) as string[];
  return (
    <div className="mt-2 space-y-2 rounded-lg border border-gold-500/20 bg-gold-500/[0.04] p-2.5 text-[11px]">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-semibold text-gold-700">{sourceLabel}</span>
        {temp && <span className={`rounded px-1.5 py-0.5 ${temp.cls}`}>{temp.label}</span>}
        {url && (
          <a href={url} target="_blank" rel="noreferrer" className="ml-auto inline-flex items-center gap-1 text-sky-700 hover:underline">
            <ExternalLink className="h-3 w-3" /> Notes complètes
          </a>
        )}
      </div>
      {insights.summary && <p className="text-foreground/85">{insights.summary}</p>}
      {facts.length > 0 && <p className="text-foreground/80">{facts.join(" · ")}</p>}
      <List title="Besoins" items={insights.needs} />
      <List title="Décisions" items={insights.decisions} />
      <List title="Freins" items={insights.objections} />
      <List title="Prochaines étapes" items={insights.nextSteps} />
    </div>
  );
}
