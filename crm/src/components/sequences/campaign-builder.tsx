"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2, Plus, Trash2, ArrowRight, Mail, Linkedin, Phone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { SenderPicker } from "@/components/sequences/sender-picker";
import { buildVars, renderTemplate, OPT_OUT_FOOTER, type OutreachChannel, type SequenceStep } from "@/lib/outreach";
import type { SenderOption } from "@/lib/sender-options";
import { campaignPresentationSchema, defaultCampaignPresentation, type CampaignPresentation } from "@/lib/campaign-email";
import { CampaignAiDesigner, CampaignPresentationEditor } from "@/components/sequences/campaign-designer";

const VARIABLES = ["polite", "firstName", "lastName", "companyName", "specialty", "sector", "city"];
const SAMPLE = buildVars({ firstName: "Sandrine", lastName: "Martin", companyName: "Cabinet Martin", specialty: "Kinésithérapie", city: "Lyon" });

const newStep = (channel: OutreachChannel, delayHours: number): SequenceStep => ({
  id: Math.random().toString(36).slice(2), channel, subject: "", body: "", delayHours,
});

export function CampaignBuilder({ senders, sequence }: { senders: SenderOption[]; sequence?: { id: string; name: string; description: string | null; steps: SequenceStep[]; senderAccountIds: string[]; accountId: string | null; dailyLimit: number | null; startAt: string | null; status: string; updatedAt: string; enrolled: number; presentation?: CampaignPresentation } }) {
  const router = useRouter();
  const [name, setName] = React.useState(sequence?.name ?? "");
  const [description, setDescription] = React.useState(sequence?.description ?? "");
  const [senderIds, setSenderIds] = React.useState<string[]>(() => sequence ? sequence.senderAccountIds.length ? sequence.senderAccountIds : sequence.accountId ? [sequence.accountId] : [] : senders.filter((s) => s.active && s.isDefault).map((s) => s.id));
  const [dailyLimit, setDailyLimit] = React.useState(sequence?.dailyLimit ?? 50);
  const [startAt, setStartAt] = React.useState(() => {
    if (!sequence?.startAt) return "";
    const date = new Date(sequence.startAt);
    return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
  });
  const [steps, setSteps] = React.useState<SequenceStep[]>(sequence?.steps ?? [newStep("EMAIL", 72)]);
  const [resumeCompleted, setResumeCompleted] = React.useState(false);
  const [presentation, setPresentation] = React.useState(sequence?.presentation ?? defaultCampaignPresentation);
  const [saving, setSaving] = React.useState(false);
  const fields = React.useRef<Record<string, HTMLTextAreaElement | HTMLInputElement | null>>({});

  const update = (i: number, patch: Partial<SequenceStep>) => setSteps((prev) => prev.map((s, idx) => (idx === i ? { ...s, ...patch } : s)));

  const insertVar = (i: number, key: "subject" | "body", variable: string) => {
    const el = fields.current[`${i}-${key}`];
    const current = (steps[i][key] ?? "") as string;
    const pos = el?.selectionStart ?? current.length;
    update(i, { [key]: `${current.slice(0, pos)}{${variable}}${current.slice(pos)}` });
  };

  const usesEmail = steps.some((s) => s.channel === "EMAIL");
  const errors = [
    !name.trim() && "Donne un nom à la campagne",
    usesEmail && !senderIds.length && "Sélectionne au moins une boîte d’envoi",
    steps.some((s) => !s.body.trim()) && "Chaque étape doit avoir un message",
    steps.find((s) => s.channel === "EMAIL") && !steps.find((s) => s.channel === "EMAIL")?.subject?.trim() && "Le premier email doit avoir un objet",
  ].filter(Boolean) as string[];

  const save = async () => {
    if (errors.length) return toast.error(errors[0]);
    const visual = campaignPresentationSchema.safeParse(presentation);
    if (!visual.success) return toast.error(visual.error.issues[0]?.message ?? "Présentation invalide");
    setSaving(true);
    const res = await fetch(sequence ? `/api/sequences/${sequence.id}` : "/api/sequences", {
      method: sequence ? "PATCH" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, description, steps, presentation: visual.data, dailyLimit, senderAccountIds: senderIds, startAt: startAt ? new Date(startAt).toISOString() : null, ...(sequence ? { resumeCompleted, expectedUpdatedAt: sequence.updatedAt } : {}) }),
    }).catch(() => null);
    if (!res) {
      setSaving(false);
      return toast.error("Connexion impossible. Vos modifications sont conservées à l’écran.");
    }
    const json = await res.json().catch(() => ({}));
    setSaving(false);
    if (!res.ok) return toast.error(json.error ?? "Création impossible");
    if (sequence) {
      toast.success("Campagne enregistrée. Si le contenu a changé, testez et validez la nouvelle version avant lancement.");
      router.refresh();
    } else {
      toast.success("Campagne créée — sélectionne maintenant les prospects");
      router.push(`/sequences/${json.sequence.id}?new=1`);
    }
  };

  return (
    <fieldset disabled={saving} className="space-y-5">
      <CampaignAiDesigner disabled={saving || Boolean(sequence && sequence.status !== "PAUSED")} hasContent={steps.some((step) => Boolean(step.body.trim()))} minCount={sequence?.enrolled ? sequence.steps.length : 2} onBusyChange={setSaving} onGenerated={(draft) => { setName(draft.name); setDescription(draft.description); setSteps(draft.steps.map((step, index) => ({ ...step, id: sequence?.enrolled && sequence.steps[index] ? sequence.steps[index].id : step.id }))); }} />
      {sequence && <p className="rounded-xl border border-amber-500/20 bg-amber-500/5 p-4 text-sm">Mettez la campagne en pause avant d’enregistrer. Les emails déjà envoyés restent inchangés et ne sont pas renvoyés. Les modifications s’appliquent aux étapes futures ; les délais sont comptés après l’étape précédente, avec les horaires et quotas d’envoi habituels.</p>}
      <Card>
        <CardHeader><CardTitle className="text-base">1. Campagne</CardTitle></CardHeader>
        <CardContent className="grid gap-3">
          <div className="space-y-1.5"><Label>Nom *</Label><Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex : Syndics Oise — toitures copropriétés" /></div>
          <div className="space-y-1.5"><Label>Objectif / notes</Label><Textarea rows={2} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Cible, offre, angle…" /></div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">2. Boîtes d’envoi et rythme</CardTitle>
          <CardDescription>Choisis une ou plusieurs boîtes : le CRM espace les envois de chaque boîte entre 8 h 30 et 18 h, du lundi au vendredi (Paris). Le quota est un plafond, sans rattrapage en rafale lors d’un lancement tardif.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <SenderPicker options={senders} value={senderIds} onChange={setSenderIds} />
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5"><Label>Max d’emails / jour pour cette campagne</Label><Input type="number" min={1} max={2000} value={dailyLimit} onChange={(e) => setDailyLimit(Number(e.target.value))} /></div>
            <div className="space-y-1.5"><Label>Début des envois (vide = dès l’inscription)</Label><Input type="datetime-local" value={startAt} onChange={(e) => setStartAt(e.target.value)} /></div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">3. Messages</CardTitle>
          <CardDescription>Clique sur une variable pour l’insérer. L’aperçu utilise un prospect fictif. La signature de la boîte et une mention de désinscription (« répondez STOP ») sont ajoutées automatiquement. Les délais sont relatifs : pour une relance à J+3 puis J+7, indique 3 jours après le premier email, puis 4 jours après la première relance.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {steps.map((step, i) => (
            <div key={step.id} className="space-y-3 rounded-xl border border-black/10 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-medium">
                  Étape {i + 1}
                  <div className="flex rounded-lg border border-black/10 p-0.5">
                    {(["EMAIL", "CALL", "LINKEDIN"] as const).map((c) => (
                      <button key={c} type="button" onClick={() => update(i, { channel: c })}
                        className={`flex items-center gap-1 rounded-md px-2 py-1 text-xs ${step.channel === c ? "bg-black/10 text-foreground" : "text-muted-foreground"}`}>
                        {c === "EMAIL" ? <Mail className="h-3 w-3" /> : c === "CALL" ? <Phone className="h-3 w-3" /> : <Linkedin className="h-3 w-3" />}
                        {c === "EMAIL" ? "Email" : c === "CALL" ? "Appel (tâche)" : "LinkedIn (manuel)"}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                  {i < steps.length - 1 || steps.length === 1 ? (
                    <>Étape suivante après
                      <Input type="number" min={1} max={30} className="h-8 w-16" value={Math.round(step.delayHours / 24)} onChange={(e) => update(i, { delayHours: Math.max(1, Number(e.target.value)) * 24 })} />
                      jour(s)</>
                  ) : <span>Dernière étape</span>}
                  {steps.length > 1 && (!sequence?.enrolled || i >= sequence.steps.length) && <Button size="icon" variant="ghost" aria-label={`Supprimer l’étape ${i + 1}`} onClick={() => setSteps((p) => p.filter((_, idx) => idx !== i))}><Trash2 className="h-4 w-4" /></Button>}
                </div>
              </div>

              {i > 0 && <div className="space-y-1.5"><Label>Condition à cette échéance</Label><select className="h-10 w-full rounded-md border bg-background px-3 text-sm" value={step.condition ?? "NO_REPLY"} onChange={(e) => update(i, { condition: e.target.value as "NO_REPLY" | "REPLIED" })}><option value="NO_REPLY">Seulement si aucune réponse</option><option value="REPLIED">Seulement si le prospect a répondu</option></select><p className="text-xs text-muted-foreground">Une condition non remplie fait passer cette étape. Sans étape « a répondu », une réponse arrête automatiquement les relances. STOP arrête toujours tout.</p></div>}
              <div className="flex flex-wrap gap-1">
                {VARIABLES.map((v) => (
                  <button key={v} type="button" onClick={() => insertVar(i, "body", v)} className="rounded-md bg-black/[0.05] px-2 py-0.5 font-mono text-[11px] text-gold-600 hover:bg-black/10">{`{${v}}`}</button>
                ))}
              </div>
              {step.channel === "EMAIL" && (
                <Input ref={(el) => { fields.current[`${i}-subject`] = el; }} value={step.subject} onChange={(e) => update(i, { subject: e.target.value })}
                  placeholder={i === 0 ? "Objet : {firstName}, l’entretien de vos toitures sans échafaudage ?" : "Objet — laisser vide pour répondre dans le même fil (Re: …)"} />
              )}
              <Textarea ref={(el) => { fields.current[`${i}-body`] = el; }} rows={7} value={step.body} onChange={(e) => update(i, { body: e.target.value })}
                placeholder={step.channel === "EMAIL" ? "Bonjour {polite},\n\nJe me permets de vous contacter…" : step.channel === "CALL" ? "Script d’appel : une tâche « Appeler » est créée avec ce texte." : "Message LinkedIn : une tâche sera créée pour l’envoyer à la main."} />
              {step.body && (
                <div className="rounded-lg bg-black/[0.02] p-3 text-xs">
                  <p className="mb-1 uppercase tracking-wider text-muted-foreground">Aperçu</p>
                  {step.channel === "EMAIL" && <p className="mb-2 font-medium">{renderTemplate(step.subject ?? "", SAMPLE)}</p>}
                  <p className="whitespace-pre-wrap text-foreground/85">{renderTemplate(step.body, SAMPLE)}</p>
                  {step.channel === "EMAIL" && <p className="mt-2 text-muted-foreground">—<br />{OPT_OUT_FOOTER}</p>}
                </div>
              )}
            </div>
          ))}
          {sequence && steps.length > sequence.steps.length && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={resumeCompleted} onChange={(e) => setResumeCompleted(e.target.checked)} /> Appliquer les nouvelles étapes aussi aux parcours terminés sans réponse (jamais aux désinscrits ou adresses en erreur).</label>}
          <div className="flex gap-2">
            <Button disabled={steps.length >= 20} variant="outline" onClick={() => setSteps((p) => [...p, newStep("EMAIL", 72)])}><Plus className="h-4 w-4" /> Relance email</Button>
            <Button disabled={steps.length >= 20} variant="outline" onClick={() => setSteps((p) => [...p, newStep("LINKEDIN", 48)])}><Plus className="h-4 w-4" /> Étape LinkedIn</Button>
          </div>
        </CardContent>
      </Card>

      <CampaignPresentationEditor value={presentation} onChange={setPresentation} body={renderTemplate(steps.find((step) => step.channel === "EMAIL")?.body ?? "", SAMPLE)} />
      <div className="flex items-center justify-between gap-3">
        <p className="text-xs text-muted-foreground">{errors[0] ?? "Enregistrement en pause : choisissez les prospects, testez puis validez avant tout envoi."}</p>
        <Button onClick={save} disabled={saving || Boolean(sequence && sequence.status !== "PAUSED")}>
          {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArrowRight className="h-4 w-4" />} {sequence ? "Enregistrer les modifications" : "Créer et choisir les prospects"}
        </Button>
      </div>
    </fieldset>
  );
}
