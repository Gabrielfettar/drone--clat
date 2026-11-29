"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2, Pencil, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { BUILDINGS, MATERIALS, SERVICES } from "@/lib/business";
import { CLIENT_TYPE_META, CLIENT_TYPES } from "@/lib/constants";
import type { ClientType } from "@prisma/client";

export type Property = {
  clientType: ClientType; building: string; services: string[]; surfaceM2: number | null; material: string; height: string;
  condition: string; access: string; streetAddress: string; postalCode: string; city: string; photosUrl: string;
};

const HEIGHTS = ["Plain-pied (moins de 5 m)", "1 étage (5 à 8 m)", "2 étages (8 à 12 m)", "Plus de 12 m", "Je ne sais pas"];
const CONDITIONS = ["Légèrement sale", "Mousses visibles", "Très encrassé", "Tuiles ou éléments abîmés", "Je ne sais pas"];
const ACCESS = ["Accès facile autour du bâtiment", "Accès limité (mitoyen, rue étroite)", "Arbres ou câbles à proximité", "Je ne sais pas"];

export const selectClass = "flex h-9 w-full rounded-md border border-input bg-background px-3 text-sm focus:outline-none focus:ring-1 focus:ring-ring";

function Choice({ label, value, options, onChange }: { label: string; value: string; options: readonly string[]; onChange: (v: string) => void }) {
  return (
    <div className="space-y-1">
      <Label className="text-xs">{label}</Label>
      <select className={selectClass} value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">—</option>
        {[...new Set([...(value && !options.includes(value) ? [value] : []), ...options])].map((o) => <option key={o} value={o}>{o}</option>)}
      </select>
    </div>
  );
}

/** Fiche prospect : bâtiment, prestations, surface et adresse du bien à traiter. */
export function EditPropertyDialog({ leadId, initial }: { leadId: string; initial: Property }) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [p, setP] = React.useState(initial);
  const [saving, setSaving] = React.useState(false);
  React.useEffect(() => { if (open) setP(initial); }, [open, initial]);

  const toggle = (s: string) => setP({ ...p, services: p.services.includes(s) ? p.services.filter((x) => x !== s) : [...p.services, s] });
  const save = async () => {
    const changes = Object.fromEntries(Object.entries(p).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(initial[k as keyof Property])));
    if (!Object.keys(changes).length) return setOpen(false);
    setSaving(true);
    const res = await fetch(`/api/leads/${leadId}/property`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(changes) });
    const json = await res.json().catch(() => ({}));
    setSaving(false);
    if (!res.ok) return toast.error(json.error ?? "Enregistrement impossible");
    toast.success("Bien à traiter enregistré", json.notes?.length ? { description: json.notes.join(" · ") } : undefined);
    setOpen(false);
    router.refresh();
  };

  return (
    <Dialog open={open} onOpenChange={(v) => !saving && setOpen(v)}>
      <DialogTrigger asChild>
        <Button size="sm" variant="ghost" className="h-7 px-2 text-xs"><Pencil className="h-3.5 w-3.5" /> Modifier</Button>
      </DialogTrigger>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Bien à traiter</DialogTitle>
          <DialogDescription>Ce qui sert à chiffrer le devis et préparer le vol. Une nouvelle adresse recalcule la distance depuis la base.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <Label className="text-xs">Type de client</Label>
            <select className={selectClass} value={p.clientType} onChange={(e) => setP({ ...p, clientType: e.target.value as ClientType })}>
              {CLIENT_TYPES.map((t) => <option key={t} value={t}>{CLIENT_TYPE_META[t].label}</option>)}
            </select>
          </div>
          <Choice label="Bâtiment" value={p.building} options={BUILDINGS} onChange={(v) => setP({ ...p, building: v })} />
          <div className="space-y-1 sm:col-span-2">
            <Label className="text-xs">Prestations</Label>
            <div className="flex flex-wrap gap-2">
              {SERVICES.map((s) => (
                <button key={s} type="button" onClick={() => toggle(s)}
                  className={`rounded-full border px-3 py-1 text-xs transition-colors ${p.services.includes(s) ? "border-gold-500 bg-gold-500/15 text-foreground" : "border-black/10 text-muted-foreground hover:bg-black/[0.04]"}`}>
                  {s}
                </button>
              ))}
            </div>
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Surface (m²)</Label>
            <Input type="number" min={0} value={p.surfaceM2 ?? ""} onChange={(e) => setP({ ...p, surfaceM2: e.target.value ? Math.round(Number(e.target.value)) : null })} />
          </div>
          <Choice label="Matériau" value={p.material} options={MATERIALS} onChange={(v) => setP({ ...p, material: v })} />
          <Choice label="Hauteur" value={p.height} options={HEIGHTS} onChange={(v) => setP({ ...p, height: v })} />
          <Choice label="État" value={p.condition} options={CONDITIONS} onChange={(v) => setP({ ...p, condition: v })} />
          <div className="sm:col-span-2"><Choice label="Accès" value={p.access} options={ACCESS} onChange={(v) => setP({ ...p, access: v })} /></div>
          <div className="space-y-1 sm:col-span-2">
            <Label className="text-xs">Adresse du bien</Label>
            <Input value={p.streetAddress} placeholder="12 rue des Lilas" onChange={(e) => setP({ ...p, streetAddress: e.target.value })} />
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Code postal</Label>
            <Input value={p.postalCode} placeholder="60200" onChange={(e) => setP({ ...p, postalCode: e.target.value })} />
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Commune</Label>
            <Input value={p.city} placeholder="Compiègne" onChange={(e) => setP({ ...p, city: e.target.value })} />
          </div>
          <div className="space-y-1 sm:col-span-2">
            <Label className="text-xs">Lien des photos (Drive…)</Label>
            <Input value={p.photosUrl} placeholder="https://drive.google.com/…" onChange={(e) => setP({ ...p, photosUrl: e.target.value })} />
          </div>
        </div>
        <Button onClick={save} disabled={saving}>{saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} Enregistrer</Button>
      </DialogContent>
    </Dialog>
  );
}
