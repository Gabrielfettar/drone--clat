"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2, Save, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { SERVICES } from "@/lib/business";
import { INTERVENTION_STATUS_META, INTERVENTION_STATUSES } from "@/lib/constants";
import { selectClass } from "@/components/leads/edit-property-dialog";
import { assignableLabel, type Assignable } from "@/lib/team-shared";
import type { InterventionStatus } from "@prisma/client";

export type InterventionValues = {
  title: string; status: InterventionStatus; services: string[]; surfaceM2: number | null;
  address: string; postalCode: string; city: string; scheduledAt: string; durationMin: number;
  amountHt: number | null; vatRate: number; invoiceRef: string; flightZone: string; authorization: string;
  products: string; weatherNote: string; beforePhotosUrl: string; afterPhotosUrl: string; notes: string; pilotId: string; crewIds: string[];
};

export const emptyIntervention: InterventionValues = {
  title: "", status: "TO_SCHEDULE", services: [], surfaceM2: null, address: "", postalCode: "", city: "", scheduledAt: "",
  durationMin: 240, amountHt: null, vatRate: 10, invoiceRef: "", flightZone: "", authorization: "", products: "",
  weatherNote: "", beforePhotosUrl: "", afterPhotosUrl: "", notes: "", pilotId: "", crewIds: [],
};

/** « 2026-12-03T09:00 » (heure de Paris saisie) → ISO avec fuseau. */
function localToIso(v: string) {
  if (!v) return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

export function InterventionForm({ id, leadId, dealId, initial, onDone }: {
  id?: string; leadId?: string | null; dealId?: string | null; initial: InterventionValues; onDone?: () => void;
}) {
  const router = useRouter();
  const [v, setV] = React.useState(initial);
  const [saving, setSaving] = React.useState(false);
  const set = <K extends keyof InterventionValues>(k: K, val: InterventionValues[K]) => setV((p) => ({ ...p, [k]: val }));
  const toggle = (s: string) => set("services", v.services.includes(s) ? v.services.filter((x) => x !== s) : [...v.services, s]);
  const toggleCrew = (uid: string) => set("crewIds", v.crewIds.includes(uid) ? v.crewIds.filter((x) => x !== uid) : [...v.crewIds, uid]);

  // Qui envoyer : équipes terrain d'abord, prestation maîtrisée, puis la plus proche du client
  const [people, setPeople] = React.useState<Assignable[]>([]);
  const day = v.scheduledAt.slice(0, 10);
  const servicesKey = v.services.join("|");
  React.useEffect(() => {
    const q = new URLSearchParams();
    if (leadId) q.set("leadId", leadId);
    if (id) q.set("interventionId", id);
    if (servicesKey) q.set("services", servicesKey);
    if (day) q.set("day", `${day}T12:00:00`);
    fetch(`/api/team/assignable?${q}`).then((r) => (r.ok ? r.json() : [])).then((p) => setPeople(Array.isArray(p) ? p : [])).catch(() => setPeople([]));
  }, [leadId, id, servicesKey, day]);
  const crewChoices = people.filter((p) => p.id !== v.pilotId);

  const save = async () => {
    if (v.title.trim().length < 2) return toast.error("Donnez un titre au chantier");
    setSaving(true);
    const body = {
      ...v, scheduledAt: localToIso(v.scheduledAt), pilotId: v.pilotId || null, crewIds: v.crewIds.filter((c) => c !== v.pilotId),
      ...(id ? {} : { leadId: leadId ?? null, dealId: dealId ?? null }),
    };
    const res = await fetch(id ? `/api/interventions/${id}` : "/api/interventions", { method: id ? "PATCH" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const json = await res.json().catch(() => ({}));
    setSaving(false);
    if (!res.ok) return toast.error(json.error ?? "Enregistrement impossible", json.issues ? { description: json.issues.join(" · ") } : undefined);
    toast.success(id ? "Chantier enregistré" : "Chantier créé : l’opportunité passe en « Signé »");
    onDone?.();
    if (!id && json.id) router.push(`/interventions/${json.id}`);
    else router.refresh();
  };

  const remove = async () => {
    if (!id || !window.confirm("Supprimer ce chantier ? (l’événement d’agenda est retiré aussi)")) return;
    const res = await fetch(`/api/interventions/${id}`, { method: "DELETE" });
    if (!res.ok) return toast.error("Suppression impossible");
    toast.success("Chantier supprimé");
    router.push("/interventions");
  };

  const ttc = v.amountHt ? Math.round(v.amountHt * (1 + v.vatRate / 100)) : null;

  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1 sm:col-span-2">
          <Label className="text-xs">Titre</Label>
          <Input value={v.title} onChange={(e) => set("title", e.target.value)} placeholder="Démoussage toiture — Dupont, Margny" />
        </div>
        <div className="space-y-1">
          <Label className="text-xs">Statut</Label>
          <select className={selectClass} value={v.status} onChange={(e) => set("status", e.target.value as InterventionStatus)}>
            {INTERVENTION_STATUSES.map((s) => <option key={s} value={s}>{INTERVENTION_STATUS_META[s].label}</option>)}
          </select>
        </div>
        <div className="space-y-1">
          <Label className="text-xs">Responsable du chantier (pilote / équipe)</Label>
          <select className={selectClass} value={v.pilotId} onChange={(e) => set("pilotId", e.target.value)}>
            <option value="">— À attribuer —</option>
            {people.map((p) => <option key={p.id} value={p.id}>{assignableLabel(p)}</option>)}
          </select>
          {people[0] && !v.pilotId && <p className="text-[11px] text-muted-foreground">Suggestion : {people[0].name}{people[0].distanceKm != null ? ` (${people[0].distanceKm} km)` : ""}</p>}
        </div>
        {crewChoices.length > 0 && (
          <div className="space-y-1 sm:col-span-2">
            <Label className="text-xs">Équipiers (voient aussi le chantier dans leur espace)</Label>
            <div className="flex flex-wrap gap-2">
              {crewChoices.map((p) => (
                <button key={p.id} type="button" onClick={() => toggleCrew(p.id)} title={assignableLabel(p)}
                  className={`rounded-full border px-3 py-1 text-xs transition-colors ${v.crewIds.includes(p.id) ? "border-gold-500 bg-gold-500/15 text-foreground" : "border-black/10 text-muted-foreground hover:bg-black/[0.04]"} ${p.busy ? "line-through decoration-amber-600/60" : ""}`}>
                  {p.name ?? "—"}{p.distanceKm != null ? ` · ${p.distanceKm} km` : ""}
                </button>
              ))}
            </div>
          </div>
        )}
        <div className="space-y-1">
          <Label className="text-xs">Date et heure</Label>
          <Input type="datetime-local" value={v.scheduledAt} onChange={(e) => set("scheduledAt", e.target.value)} />
        </div>
        <div className="space-y-1">
          <Label className="text-xs">Durée prévue (min)</Label>
          <Input type="number" min={15} step={15} value={v.durationMin} onChange={(e) => set("durationMin", Math.max(15, Number(e.target.value) || 15))} />
        </div>
        <div className="space-y-1 sm:col-span-2">
          <Label className="text-xs">Prestations</Label>
          <div className="flex flex-wrap gap-2">
            {SERVICES.map((s) => (
              <button key={s} type="button" onClick={() => toggle(s)}
                className={`rounded-full border px-3 py-1 text-xs transition-colors ${v.services.includes(s) ? "border-gold-500 bg-gold-500/15 text-foreground" : "border-black/10 text-muted-foreground hover:bg-black/[0.04]"}`}>
                {s}
              </button>
            ))}
          </div>
        </div>
        <div className="space-y-1">
          <Label className="text-xs">Surface (m²)</Label>
          <Input type="number" min={0} value={v.surfaceM2 ?? ""} onChange={(e) => set("surfaceM2", e.target.value ? Math.round(Number(e.target.value)) : null)} />
        </div>
        <div className="space-y-1">
          <Label className="text-xs">Adresse</Label>
          <Input value={v.address} onChange={(e) => set("address", e.target.value)} />
        </div>
        <div className="space-y-1">
          <Label className="text-xs">Code postal</Label>
          <Input value={v.postalCode} onChange={(e) => set("postalCode", e.target.value)} />
        </div>
        <div className="space-y-1">
          <Label className="text-xs">Commune</Label>
          <Input value={v.city} onChange={(e) => set("city", e.target.value)} />
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="space-y-1">
          <Label className="text-xs">Montant HT (€)</Label>
          <Input type="number" min={0} value={v.amountHt ?? ""} onChange={(e) => set("amountHt", e.target.value ? Math.round(Number(e.target.value)) : null)} />
        </div>
        <div className="space-y-1">
          <Label className="text-xs">TVA</Label>
          <select className={selectClass} value={v.vatRate} onChange={(e) => set("vatRate", Number(e.target.value))}>
            <option value={10}>10 % (logement de plus de 2 ans)</option>
            <option value={20}>20 %</option>
            <option value={5.5}>5,5 %</option>
            <option value={0}>0 % (non assujetti)</option>
          </select>
        </div>
        <div className="space-y-1">
          <Label className="text-xs">N° de facture</Label>
          <Input value={v.invoiceRef} onChange={(e) => set("invoiceRef", e.target.value)} />
        </div>
        {ttc !== null && <p className="text-xs text-muted-foreground sm:col-span-3">Soit {ttc.toLocaleString("fr-FR")} € TTC.</p>}
      </div>

      <div className="space-y-3 rounded-xl border border-black/5 bg-black/[0.02] p-4">
        <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Préparation du vol</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <Label className="text-xs">Zone de vol (Géoportail)</Label>
            <Input value={v.flightZone} placeholder="Hors agglomération, pas de zone réglementée…" onChange={(e) => set("flightZone", e.target.value)} />
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Déclaration / autorisation</Label>
            <Input value={v.authorization} placeholder="Déclaration préfecture, accord mairie…" onChange={(e) => set("authorization", e.target.value)} />
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Produit(s) et dosage</Label>
            <Input value={v.products} onChange={(e) => set("products", e.target.value)} />
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Météo</Label>
            <Input value={v.weatherNote} placeholder="Vent, pluie prévue, gel…" onChange={(e) => set("weatherNote", e.target.value)} />
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Photos avant (lien)</Label>
            <Input value={v.beforePhotosUrl} placeholder="https://drive.google.com/…" onChange={(e) => set("beforePhotosUrl", e.target.value)} />
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Photos après (lien)</Label>
            <Input value={v.afterPhotosUrl} placeholder="https://drive.google.com/…" onChange={(e) => set("afterPhotosUrl", e.target.value)} />
          </div>
        </div>
      </div>

      <div className="space-y-1">
        <Label className="text-xs">Notes</Label>
        <Textarea rows={4} value={v.notes} onChange={(e) => set("notes", e.target.value)} placeholder="Accès, voisinage prévenu, matériel, points d’attention…" />
      </div>

      <div className="flex items-center justify-between gap-2">
        <Button onClick={save} disabled={saving}>{saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} {id ? "Enregistrer" : "Créer le chantier"}</Button>
        {id && <Button variant="ghost" className="text-rose-700" onClick={remove}><Trash2 className="h-4 w-4" /> Supprimer</Button>}
      </div>
    </div>
  );
}
