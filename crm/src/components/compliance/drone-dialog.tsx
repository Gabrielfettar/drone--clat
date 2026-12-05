"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2, Pencil, Plus, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { selectClass } from "@/components/leads/edit-property-dialog";

export type DroneForm = {
  id?: string; name: string; manufacturer: string; model: string; serialNumber: string; registrationNo: string; remoteIdNo: string;
  classMark: string; category: string; mtomKg: string; flightHours: string; purchasedAt: string; lastMaintenanceAt: string; nextMaintenanceAt: string;
  status: "ACTIVE" | "MAINTENANCE" | "GROUNDED" | "RETIRED"; notes: string;
};
const empty: DroneForm = { name: "", manufacturer: "", model: "", serialNumber: "", registrationNo: "", remoteIdNo: "", classMark: "", category: "Spécifique", mtomKg: "", flightHours: "0", purchasedAt: "", lastMaintenanceAt: "", nextMaintenanceAt: "", status: "ACTIVE", notes: "" };

/** Ajout ou modification d'un drone de la flotte. */
export function DroneDialog({ initial }: { initial?: DroneForm }) {
  const router = useRouter();
  const editing = Boolean(initial?.id);
  const [open, setOpen] = React.useState(false);
  const [d, setD] = React.useState<DroneForm>(initial ?? empty);
  const [busy, setBusy] = React.useState(false);
  React.useEffect(() => { if (open) setD(initial ?? empty); }, [open, initial]);
  const set = <K extends keyof DroneForm>(k: K, v: DroneForm[K]) => setD((p) => ({ ...p, [k]: v }));
  const field = (k: keyof DroneForm, label: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <div className="space-y-1.5"><Label htmlFor={`drone-${k}`}>{label}</Label><Input id={`drone-${k}`} value={d[k] as string} onChange={(e) => set(k, e.target.value as never)} {...props} /></div>
  );

  const save = async () => {
    setBusy(true);
    const { id, mtomKg, flightHours, ...rest } = d;
    const body = { ...rest, mtomKg: mtomKg ? Number(mtomKg.replace(",", ".")) : null, flightHours: flightHours ? Number(flightHours.replace(",", ".")) : 0 };
    const res = await fetch(editing ? `/api/compliance/drones/${id}` : "/api/compliance/drones", { method: editing ? "PATCH" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const json = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) return toast.error(json.error ?? "Enregistrement impossible", json.issues ? { description: json.issues.join(" · ") } : undefined);
    toast.success(editing ? "Drone enregistré" : "Drone ajouté à la flotte");
    setOpen(false);
    if (!editing && json.id) router.push(`/conformite/drones/${json.id}`); else router.refresh();
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {editing ? <Button size="sm" variant="outline" className="gap-1.5"><Pencil className="h-3.5 w-3.5" /> Modifier</Button> : <Button size="sm" className="gap-1.5"><Plus className="h-4 w-4" /> Ajouter un drone</Button>}
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{editing ? "Modifier le drone" : "Nouveau drone"}</DialogTitle>
          <DialogDescription>Identifiants officiels, classe, révisions : les documents se déposent ensuite sur sa fiche.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          {field("name", "Nom d’usage *", { placeholder: "Drone 1, Agras Compiègne…" })}
          <div className="space-y-1.5"><Label htmlFor="drone-status">État</Label>
            <select id="drone-status" className={selectClass} value={d.status} onChange={(e) => set("status", e.target.value as DroneForm["status"])}>
              <option value="ACTIVE">En service</option><option value="MAINTENANCE">En révision</option><option value="GROUNDED">Immobilisé</option><option value="RETIRED">Retiré</option>
            </select>
          </div>
          {field("manufacturer", "Constructeur")}
          {field("model", "Modèle")}
          {field("serialNumber", "N° de série")}
          {field("registrationNo", "N° d’enregistrement (AlphaTango)")}
          {field("remoteIdNo", "Identifiant signalement / Remote ID")}
          {field("classMark", "Classe (C0 à C6, sans classe)")}
          {field("category", "Catégorie d’exploitation", { placeholder: "Ouverte, Spécifique (STS, PDRA, SORA)" })}
          {field("mtomKg", "Masse max. au décollage (kg)", { inputMode: "decimal" })}
          {field("flightHours", "Heures de vol", { inputMode: "decimal" })}
          {field("purchasedAt", "Date d’achat", { type: "date" })}
          {field("lastMaintenanceAt", "Dernière révision", { type: "date" })}
          {field("nextMaintenanceAt", "Prochaine révision", { type: "date" })}
          <div className="space-y-1.5 sm:col-span-2"><Label htmlFor="drone-notes">Notes (batteries, buses, pièces changées…)</Label><Textarea id="drone-notes" rows={3} value={d.notes} onChange={(e) => set("notes", e.target.value)} /></div>
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="ghost" onClick={() => setOpen(false)}>Annuler</Button>
          <Button onClick={save} disabled={busy || !d.name.trim()}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} Enregistrer</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
