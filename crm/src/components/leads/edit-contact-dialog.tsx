"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2, Pencil, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";

type Contact = { firstName: string; lastName: string; jobTitle: string; companyName: string; email: string; phone: string; linkedinUrl: string; website: string; siren: string };

const FIELDS: { key: keyof Contact; label: string; placeholder?: string; type?: string; wide?: boolean }[] = [
  { key: "firstName", label: "Prénom" },
  { key: "lastName", label: "Nom" },
  { key: "jobTitle", label: "Fonction", placeholder: "Gestionnaire, responsable technique…" },
  { key: "companyName", label: "Entreprise" },
  { key: "email", label: "Email", type: "email", placeholder: "prenom.nom@entreprise.fr" },
  { key: "phone", label: "Téléphone", placeholder: "06 12 34 56 78" },
  { key: "linkedinUrl", label: "LinkedIn", placeholder: "https://www.linkedin.com/in/…", wide: true },
  { key: "website", label: "Site web", placeholder: "entreprise.fr", wide: true },
  { key: "siren", label: "SIREN / SIRET ou lien Pappers", placeholder: "947 352 373 ou https://www.pappers.fr/entreprise/…", wide: true },
];

/** Lead page: add or fix contact details forgotten at import / detection. */
export function EditContactDialog({ leadId, initial }: { leadId: string; initial: Contact }) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [c, setC] = React.useState(initial);
  const [saving, setSaving] = React.useState(false);

  React.useEffect(() => { if (open) setC(initial); }, [open, initial]);

  const save = async () => {
    // Only send what changed
    const changes = Object.fromEntries(Object.entries(c).filter(([k, v]) => v !== initial[k as keyof Contact]));
    if (!Object.keys(changes).length) return setOpen(false);
    setSaving(true);
    const res = await fetch(`/api/leads/${leadId}/contact`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(changes) });
    const json = await res.json().catch(() => ({}));
    setSaving(false);
    if (!res.ok) return toast.error(json.error ?? "Enregistrement impossible");
    toast.success("Coordonnées enregistrées", json.notes?.length ? { description: json.notes.join(" · ") } : undefined);
    setOpen(false);
    router.refresh();
  };

  return (
    <Dialog open={open} onOpenChange={(v) => !saving && setOpen(v)}>
      <DialogTrigger asChild>
        <Button size="sm" variant="ghost" className="h-7 px-2 text-xs"><Pencil className="h-3.5 w-3.5" /> Modifier</Button>
      </DialogTrigger>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>Coordonnées du prospect</DialogTitle>
          <DialogDescription>Complète ou corrige ce qui manque. Un nouvel email rattache ses anciens échanges à la fiche ; le SIREN (clients pros) récupère les données Pappers.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          {FIELDS.map((f) => (
            <div key={f.key} className={`space-y-1 ${f.wide ? "sm:col-span-2" : ""}`}>
              <Label className="text-xs">{f.label}</Label>
              <Input type={f.type ?? "text"} value={c[f.key]} placeholder={f.placeholder} onChange={(e) => setC({ ...c, [f.key]: e.target.value })} />
            </div>
          ))}
        </div>
        <Button onClick={save} disabled={saving}>{saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} Enregistrer</Button>
      </DialogContent>
    </Dialog>
  );
}
