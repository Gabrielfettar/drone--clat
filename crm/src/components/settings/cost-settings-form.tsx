"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Loader2, Save } from "lucide-react";
import { toast } from "sonner";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { CostSettings } from "@/lib/cost-model";

type Key = Exclude<keyof CostSettings, "hydrofuge">;
type Field = { key: Key; label: string; unit: string; hint?: string };

const GROUPS: { title: string; description: string; fields: Field[] }[] = [
  { title: "Produits", description: "Prix d'achat HT au litre, d'après les devis fournisseurs. Les quantités suivent les fiches Dalep.", fields: [
    { key: "vertPricePerL", label: "Dalep vert (2100)", unit: "€ / L" },
    { key: "bleuPricePerL", label: "Dalep bleu (D21)", unit: "€ / L" },
  ] },
  { title: "Droniste et équipe", description: "Ce que vous payez par passage. Le CRM choisit demi-journée ou journée selon le temps calculé.", fields: [
    { key: "pilotHalfDay", label: "Droniste, demi-journée", unit: "€ HT" },
    { key: "pilotFullDay", label: "Droniste, journée", unit: "€ HT" },
    { key: "helperHalfDay", label: "Aide au sol, demi-journée", unit: "€ HT", hint: "Laisser vide si personne" },
    { key: "helperFullDay", label: "Aide au sol, journée", unit: "€ HT" },
    { key: "halfDayHours", label: "Une demi-journée, c'est jusqu'à", unit: "heures" },
    { key: "fullDayHours", label: "Une journée, c'est jusqu'à", unit: "heures" },
  ] },
  { title: "Temps de chantier", description: "À ajuster avec les vrais temps des premiers chantiers. Le trajet aller-retour est ajouté automatiquement.", fields: [
    { key: "productivityM2PerHour", label: "Rendement du drone", unit: "m² / heure" },
    { key: "setupMinutes", label: "Installation + rangement, par passage", unit: "minutes" },
  ] },
  { title: "Déplacements et frais", description: "Distance réelle par la route depuis Compiègne (IGN), aller et retour.", fields: [
    { key: "costPerKm", label: "Coût du Kangoo au km", unit: "€ / km", hint: "Carburant + usure" },
    { key: "fixedPerJob", label: "Frais fixes par chantier", unit: "€ HT", hint: "Usure du drone, assurance… (optionnel)" },
  ] },
  { title: "Prix conseillé", description: "Prix conseillé = coût de revient × coefficient (charges, marge).", fields: [
    { key: "coefficient", label: "Coefficient", unit: "×", hint: "Exemple : 2,2" },
  ] },
  { title: "Calcul de la surface", description: "Pente utilisée quand l'IGN n'a pas les hauteurs du toit. Toujours modifiable sur chaque fiche.", fields: [
    { key: "defaultPitchDeg", label: "Pente par défaut", unit: "degrés" },
  ] },
];

export function CostSettingsForm({ initial, canEdit, grid, googleEnabled }: { initial: CostSettings; canEdit: boolean; grid: { small: number; large: number; from: number; minimum: number }; googleEnabled: boolean }) {
  const router = useRouter();
  const toText = (v: number | null) => (v == null ? "" : String(v).replace(".", ","));
  const [values, setValues] = React.useState<Record<Key, string>>(() => Object.fromEntries(GROUPS.flatMap((g) => g.fields).map((f) => [f.key, toText(initial[f.key] as number | null)])) as Record<Key, string>);
  const [hydrofuge, setHydrofuge] = React.useState(initial.hydrofuge);
  const [saving, setSaving] = React.useState(false);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/settings/costs", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...values, hydrofuge }) });
      const json = await res.json().catch(() => null);
      if (!res.ok) throw new Error(json?.error ?? "Erreur");
      setValues(Object.fromEntries(Object.keys(values).map((k) => [k, toText(json[k])])) as Record<Key, string>);
      toast.success("Tarifs enregistrés : les fiches sont recalculées");
      router.refresh();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={save} className="space-y-4">
      {GROUPS.map((g) => (
        <Card key={g.title}>
          <CardHeader className="pb-3"><CardTitle className="text-base">{g.title}</CardTitle><CardDescription>{g.description}</CardDescription></CardHeader>
          <CardContent className="grid gap-3 sm:grid-cols-2">
            {g.fields.map((f) => (
              <label key={f.key} className="space-y-1 text-sm">
                <span className="font-medium">{f.label}</span>
                <div className="flex items-center gap-2">
                  <Input inputMode="decimal" disabled={!canEdit} value={values[f.key]} placeholder="à renseigner" onChange={(e) => setValues((v) => ({ ...v, [f.key]: e.target.value }))} />
                  <span className="w-20 shrink-0 text-xs text-muted-foreground">{f.unit}</span>
                </div>
                {f.hint && <span className="text-xs text-muted-foreground">{f.hint}</span>}
              </label>
            ))}
            {g.title === "Produits" && (
              <fieldset className="space-y-2 text-sm sm:col-span-2">
                <legend className="font-medium">Hydrofuge (Dalep bleu)</legend>
                {([["nextDay", "Le lendemain, toit sec (fiche Dalep) : 2 passages"], ["mix", "Mélangé au vert en un seul passage (1 + 7 + 1)"], ["none", "Pas d'hydrofuge par défaut"]] as const).map(([v, l]) => (
                  <label key={v} className="flex items-center gap-2">
                    <input type="radio" name="hydrofuge" value={v} disabled={!canEdit} checked={hydrofuge === v} onChange={() => setHydrofuge(v)} className="h-4 w-4 shrink-0 appearance-none rounded-full border-2 border-navy-300 bg-white checked:border-[5px] checked:border-sky-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" /> {l}
                  </label>
                ))}
              </fieldset>
            )}
          </CardContent>
        </Card>
      ))}

      <Card>
        <CardHeader className="pb-3"><CardTitle className="text-base">Prix au m² et Google</CardTitle></CardHeader>
        <CardContent className="space-y-2 text-sm text-muted-foreground">
          <p>Grille au m² actuelle : {grid.small || grid.large ? `${grid.small} € sous ${grid.from} m², ${grid.large} € au-delà, minimum ${grid.minimum} €` : "pas encore réglée"}. Elle se règle dans les variables Railway du CRM (PRICE_M2_SMALL, PRICE_M2_LARGE, PRICE_LARGE_FROM_M2, PRICE_MINIMUM) : envoyez-moi vos prix.</p>
          <p>Surface Google (comparaison) : {googleEnabled ? "active" : "non activée — elle demande une clé Google Solar (GOOGLE_SOLAR_API_KEY) et un compte de facturation Google Cloud"}. Sans elle, le calcul IGN fonctionne seul.</p>
        </CardContent>
      </Card>

      {canEdit ? (
        <div className="sticky bottom-4 flex justify-end">
          <Button type="submit" disabled={saving} className="shadow-lg">{saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} Enregistrer les tarifs</Button>
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">Seul un administrateur peut modifier ces tarifs.</p>
      )}
    </form>
  );
}
