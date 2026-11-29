"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { GuidanceField } from "@/components/ai/guidance-field";
import { campaignEmail, type CampaignPresentation } from "@/lib/campaign-email";
import type { SequenceStep } from "@/lib/outreach";

type Draft = { name: string; description: string; steps: SequenceStep[] };
export function CampaignAiDesigner({ disabled, hasContent, minCount = 2, onBusyChange, onGenerated }: { disabled: boolean; hasContent: boolean; minCount?: number; onBusyChange: (value: boolean) => void; onGenerated: (draft: Draft) => void }) {
  const [sector, setSector] = useState("");
  const [guidance, setGuidance] = useState("");
  const [count, setCount] = useState(Math.max(3, minCount));
  const [loading, setLoading] = useState(false);
  async function generate() {
    if (hasContent && !window.confirm("Remplacer les modèles de messages affichés par une nouvelle campagne Claude ? Les emails déjà envoyés ne sont pas modifiés.")) return;
    setLoading(true); onBusyChange(true);
    try {
      const res = await fetch("/api/sequences/generate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ sector, guidance, count }) });
      const result = await res.json();
      if (!res.ok) throw new Error(result.error ?? "Génération impossible");
      onGenerated(result.draft);
      toast.success("Campagne rédigée. Relisez les étapes, choisissez le design puis enregistrez en pause.");
    } catch (error) { toast.error(error instanceof Error ? error.message : "Génération impossible"); }
    finally { setLoading(false); onBusyChange(false); }
  }
  return <Card><CardHeader><CardTitle className="text-base">Rédiger la campagne avec Claude</CardTitle></CardHeader><CardContent className="space-y-3">
    <p className="text-xs text-muted-foreground">Claude choisit les objets, le ton, les arguments et les relances à partir du secteur, de vos consignes et de l’offre Drone Éclat. Aucun email n’est envoyé par la génération.</p>
    <div className="grid gap-3 sm:grid-cols-2"><div className="space-y-1"><Label>Secteur ciblé</Label><Input value={sector} maxLength={200} onChange={(e) => setSector(e.target.value)} placeholder="Ex. : cabinets comptables, santé, industrie…" /></div><div className="space-y-1"><Label>Nombre d’emails (premier + relances)</Label><Input type="number" min={Math.max(2, minCount)} max={8} value={count} onChange={(e) => setCount(Number(e.target.value))} /></div></div>
    <GuidanceField value={guidance} onChange={setGuidance} placeholder="Ex. : s’adresser aux syndics de copropriété de l’Oise, proposer un diagnostic photo gratuit des toitures, ton direct sans jargon, relances à J+3 et J+7…" rows={4} />
    {minCount > 8 ? <p className="text-xs text-amber-700">Cette campagne dépasse huit étapes existantes : modifiez ses messages manuellement ou créez une nouvelle campagne IA.</p> : <Button type="button" disabled={disabled || sector.trim().length < 2 || count < Math.max(2, minCount) || count > 8} onClick={generate}>{loading ? "Claude rédige la campagne…" : "Générer les emails et relances"}</Button>}
  </CardContent></Card>;
}

export function CampaignPresentationEditor({ value, onChange, body }: { value: CampaignPresentation; onChange: (value: CampaignPresentation) => void; body: string }) {
  const update = (key: keyof CampaignPresentation, input: string) => onChange({ ...value, [key]: input });
  return <Card><CardHeader><CardTitle className="text-base">Identité visuelle des emails</CardTitle></CardHeader><CardContent className="space-y-4">
    <div className="space-y-1"><Label>Présentation</Label><select className="h-10 w-full rounded-md border bg-background px-3 text-sm" value={value.style} onChange={(e) => update("style", e.target.value)}><option value="branded">Email de marque — couleurs, logo, visuel et bouton</option><option value="plain">Email sobre — conversation personnelle</option></select></div>
    {value.style === "branded" && <><div className="grid gap-3 sm:grid-cols-3"><div className="space-y-1"><Label>Marque / entreprise affichée</Label><Input value={value.brandName} maxLength={120} onChange={(e) => update("brandName", e.target.value)} /></div><div className="space-y-1"><Label>Couleur principale</Label><Input type="color" value={value.color} onChange={(e) => update("color", e.target.value)} /></div><div className="space-y-1"><Label>Couleur d’accent</Label><Input type="color" value={value.accent} onChange={(e) => update("accent", e.target.value)} /></div></div>
    <div className="grid gap-3 sm:grid-cols-2">{(["logoUrl", "heroUrl", "ctaLabel", "ctaUrl"] as const).map((key) => <div key={key} className="space-y-1"><Label>{{ logoUrl: "Logo — URL HTTPS publique", heroUrl: "Photo ou GIF — URL HTTPS publique", ctaLabel: "Texte du bouton", ctaUrl: "Lien HTTPS du bouton" }[key]}</Label><Input value={value[key]} maxLength={key === "ctaLabel" ? 100 : 2000} onChange={(e) => update(key, e.target.value)} /></div>)}</div></>}
    <p className="text-xs text-muted-foreground">Utilisez vos propres visuels publics, pas un lien Drive privé. Les GIF peuvent être animés selon la messagerie ; certains clients n’affichent que la première image. Aucun JavaScript ni animation CSS complexe. Un design sobre reste souvent préférable pour la prospection.</p>
    <p className="text-xs font-medium">Aperçu indicatif — la signature réelle de la boîte sera visible après enregistrement.</p>
    <iframe title="Aperçu du design email" sandbox="" referrerPolicy="no-referrer" srcDoc={campaignEmail(body || "Bonjour Camille,\n\nVotre message de campagne apparaîtra ici.", "Signature de la boîte d’envoi", value).html} className="h-[520px] w-full rounded-lg border bg-white" />
  </CardContent></Card>;
}
