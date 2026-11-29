"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { KeyRound, Loader2, Pencil, Plus, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { selectClass } from "@/components/leads/edit-property-dialog";
import { SERVICES } from "@/lib/business";

export type TeamMember = {
  id?: string; name: string; email: string; role: "FIELD" | "OPERATOR"; phone: string; title: string;
  isContractor: boolean; contractorCompany: string; siret: string; baseCity: string; skills: string[];
  equipment: string; fieldNotes: string; isActive: boolean;
};

export const emptyMember: TeamMember = {
  name: "", email: "", role: "FIELD", phone: "", title: "Pilote de drone", isContractor: false, contractorCompany: "", siret: "",
  baseCity: "", skills: [], equipment: "", fieldNotes: "", isActive: true,
};

/** Mot de passe lisible à transmettre à la personne (12 caractères, sans caractères ambigus). */
function generatePassword() {
  const chars = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789";
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  return Array.from(bytes, (b) => chars[b % chars.length]).join("");
}

/** Création ou modification d'un profil terrain, depuis le compte administrateur. */
export function TeamMemberDialog({ initial }: { initial?: TeamMember }) {
  const router = useRouter();
  const editing = Boolean(initial?.id);
  const [open, setOpen] = React.useState(false);
  const [m, setM] = React.useState<TeamMember>(initial ?? emptyMember);
  const [password, setPassword] = React.useState("");
  const [saving, setSaving] = React.useState(false);
  const [access, setAccess] = React.useState<string | null>(null);
  React.useEffect(() => { if (open) { setM(initial ?? emptyMember); setPassword(editing ? "" : generatePassword()); setAccess(null); } }, [open, initial, editing]);
  const set = <K extends keyof TeamMember>(k: K, v: TeamMember[K]) => setM((p) => ({ ...p, [k]: v }));
  const toggleSkill = (s: string) => set("skills", m.skills.includes(s) ? m.skills.filter((x) => x !== s) : [...m.skills, s]);

  const save = async () => {
    setSaving(true);
    const { id, ...fields } = m;
    const body = { ...fields, ...(password ? { password } : {}) };
    const res = await fetch(editing ? `/api/team/${id}` : "/api/team", { method: editing ? "PATCH" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const json = await res.json().catch(() => ({}));
    setSaving(false);
    if (!res.ok) return toast.error(json.error ?? "Enregistrement impossible", json.issues ? { description: json.issues.join(" · ") } : undefined);
    router.refresh();
    if (password) {
      // On garde la fenêtre ouverte pour montrer l'accès à transmettre (il n'est plus lisible ensuite)
      setAccess(`Ton espace chantiers Drone Éclat\n${window.location.origin}/login\nIdentifiant : ${m.email}\nMot de passe : ${password}`);
      toast.success(editing ? "Profil enregistré" : "Profil créé");
    } else {
      toast.success("Profil enregistré");
      setOpen(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(v) => !saving && setOpen(v)}>
      <DialogTrigger asChild>
        {editing
          ? <Button size="sm" variant="ghost" className="h-7 px-2 text-xs"><Pencil className="h-3.5 w-3.5" /> Modifier</Button>
          : <Button><Plus className="h-4 w-4" /> Nouveau profil</Button>}
      </DialogTrigger>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{editing ? `Profil de ${initial?.name}` : "Nouveau pilote / équipe"}</DialogTitle>
          <DialogDescription>Salarié ou prestataire. Avec l’accès « Équipe terrain », la personne voit uniquement les chantiers qui lui sont confiés : dates, horaires, adresses, consignes.</DialogDescription>
        </DialogHeader>
        {access ? (
          <div className="space-y-3">
            <p className="text-sm">Envoie ces informations à {m.name || "la personne"} (SMS, WhatsApp…). Le mot de passe ne sera plus affiché ensuite.</p>
            <pre className="whitespace-pre-wrap rounded-lg border border-black/10 bg-black/[0.03] p-3 font-mono text-sm">{access}</pre>
            <div className="flex gap-2">
              <Button onClick={() => navigator.clipboard?.writeText(access).then(() => toast.success("Copié"), () => toast.error("Copie impossible : sélectionne le texte"))}>Copier</Button>
              <Button variant="outline" onClick={() => setOpen(false)}>Fermer</Button>
            </div>
          </div>
        ) : (<>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1"><Label className="text-xs">Nom (personne ou équipe)</Label><Input value={m.name} onChange={(e) => set("name", e.target.value)} placeholder="Lucas Martin" /></div>
          <div className="space-y-1"><Label className="text-xs">Fonction</Label><Input value={m.title} onChange={(e) => set("title", e.target.value)} placeholder="Pilote de drone, équipe nettoyage…" /></div>
          <div className="space-y-1"><Label className="text-xs">Email (identifiant de connexion)</Label><Input type="email" value={m.email} onChange={(e) => set("email", e.target.value)} /></div>
          <div className="space-y-1"><Label className="text-xs">Téléphone</Label><Input value={m.phone} onChange={(e) => set("phone", e.target.value)} placeholder="06 12 34 56 78" /></div>
          <div className="space-y-1">
            <Label className="text-xs">Statut</Label>
            <select className={selectClass} value={m.isContractor ? "1" : "0"} onChange={(e) => set("isContractor", e.target.value === "1")}>
              <option value="0">Salarié Drone Éclat</option>
              <option value="1">Prestataire externe</option>
            </select>
          </div>
          <div className="space-y-1"><Label className="text-xs">Ville de départ</Label><Input value={m.baseCity} onChange={(e) => set("baseCity", e.target.value)} placeholder="Compiègne" /></div>
          {m.isContractor && (
            <>
              <div className="space-y-1"><Label className="text-xs">Société du prestataire</Label><Input value={m.contractorCompany} onChange={(e) => set("contractorCompany", e.target.value)} /></div>
              <div className="space-y-1"><Label className="text-xs">SIRET</Label><Input value={m.siret} onChange={(e) => set("siret", e.target.value)} /></div>
            </>
          )}
          <div className="space-y-1 sm:col-span-2">
            <Label className="text-xs">Prestations maîtrisées</Label>
            <div className="flex flex-wrap gap-2">
              {SERVICES.filter((s) => s !== "Autre demande").map((s) => (
                <button key={s} type="button" onClick={() => toggleSkill(s)}
                  className={`rounded-full border px-3 py-1 text-xs ${m.skills.includes(s) ? "border-gold-500 bg-gold-500/15 text-foreground" : "border-black/10 text-muted-foreground hover:bg-black/[0.04]"}`}>{s}</button>
              ))}
            </div>
          </div>
          <div className="space-y-1 sm:col-span-2"><Label className="text-xs">Matériel, qualifications, assurances</Label><Textarea rows={2} value={m.equipment} onChange={(e) => set("equipment", e.target.value)} placeholder="Drone, n° d'enregistrement exploitant, attestation télépilote, RC pro…" /></div>
          <div className="space-y-1 sm:col-span-2"><Label className="text-xs">Notes internes (la personne ne les voit pas)</Label><Textarea rows={2} value={m.fieldNotes} onChange={(e) => set("fieldNotes", e.target.value)} placeholder="Disponibilités, tarif convenu, zone préférée…" /></div>
          <div className="space-y-1">
            <Label className="text-xs">Accès</Label>
            <select className={selectClass} value={m.role} onChange={(e) => set("role", e.target.value as TeamMember["role"])}>
              <option value="FIELD">Équipe terrain : ses chantiers seulement</option>
              <option value="OPERATOR">Technicien : accès au CRM</option>
            </select>
          </div>
          {editing && (
            <div className="space-y-1">
              <Label className="text-xs">Compte</Label>
              <select className={selectClass} value={m.isActive ? "1" : "0"} onChange={(e) => set("isActive", e.target.value === "1")}>
                <option value="1">Actif</option>
                <option value="0">Désactivé (ne peut plus se connecter)</option>
              </select>
            </div>
          )}
          <div className="space-y-1 sm:col-span-2">
            <Label className="text-xs">{editing ? "Nouveau mot de passe (laisser vide pour garder l’actuel)" : "Mot de passe"}</Label>
            <div className="flex gap-2">
              <Input value={password} onChange={(e) => setPassword(e.target.value)} className="font-mono" />
              <Button type="button" variant="outline" onClick={() => setPassword(generatePassword())}><KeyRound className="h-4 w-4" /> Générer</Button>
            </div>
            <p className="text-[11px] text-muted-foreground">Après l’enregistrement, l’adresse de connexion, l’identifiant et le mot de passe s’affichent pour être envoyés à la personne.</p>
          </div>
        </div>
        <Button onClick={save} disabled={saving}>{saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} {editing ? "Enregistrer" : "Créer le profil et l’accès"}</Button>
        </>)}
      </DialogContent>
    </Dialog>
  );
}
