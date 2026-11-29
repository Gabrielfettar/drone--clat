"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { Pencil, Trash2 } from "lucide-react";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  DialogFooter,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { LEAD_STATUSES, LEAD_STATUS_META } from "@/lib/constants";

type Lead = {
  id: string;
  firstName: string | null;
  lastName: string | null;
  email: string | null;
  phone: string | null;
  hospital: string | null;
  specialty: string | null;
  city: string | null;
  region: string | null;
  status: string;
  score: number | null;
  linkedinUrl: string | null;
  companyId: string | null;
};

export function EditLeadDialog({ lead }: { lead: Lead }) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [loading, setLoading] = React.useState(false);
  const [propagate, setPropagate] = React.useState(false);
  const [form, setForm] = React.useState({
    firstName:   lead.firstName   ?? "",
    lastName:    lead.lastName    ?? "",
    email:       lead.email       ?? "",
    phone:       lead.phone       ?? "",
    hospital:    lead.hospital    ?? "",
    specialty:   lead.specialty   ?? "",
    city:        lead.city        ?? "",
    region:      lead.region      ?? "",
    status:      lead.status,
    score:       String(lead.score ?? ""),
    linkedinUrl: lead.linkedinUrl ?? "",
  });

  React.useEffect(() => {
    if (open) {
      setForm({
        firstName:   lead.firstName   ?? "",
        lastName:    lead.lastName    ?? "",
        email:       lead.email       ?? "",
        phone:       lead.phone       ?? "",
        hospital:    lead.hospital    ?? "",
        specialty:   lead.specialty   ?? "",
        city:        lead.city        ?? "",
        region:      lead.region      ?? "",
        status:      lead.status,
        score:       String(lead.score ?? ""),
        linkedinUrl: lead.linkedinUrl ?? "",
      });
    }
  }, [open, lead]);

  function field(key: keyof typeof form) {
    return (e: React.ChangeEvent<HTMLInputElement>) =>
      setForm((f) => ({ ...f, [key]: e.target.value }));
  }

  async function deleteLead() {
    if (!window.confirm(`Supprimer définitivement "${lead.firstName} ${lead.lastName}" ? Cette action est irréversible.`)) return;
    setLoading(true);
    try {
      const res = await fetch(`/api/leads/${lead.id}`, { method: "DELETE" });
      if (!res.ok) throw new Error();
      toast.success("Lead supprimé");
      setOpen(false);
      router.refresh();
    } catch {
      toast.error("Erreur lors de la suppression");
    } finally {
      setLoading(false);
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    try {
      const body: Record<string, unknown> = {
        firstName:   form.firstName   || null,
        lastName:    form.lastName    || null,
        email:       form.email       || null,
        phone:       form.phone       || null,
        hospital:    form.hospital    || null,
        specialty:   form.specialty   || null,
        city:        form.city        || null,
        region:      form.region      || null,
        status:      form.status,
        linkedinUrl: form.linkedinUrl || null,
      };
      if (form.score !== "") body.score = Number(form.score);
      if (propagate) body.propagateToCompany = true;
      const res = await fetch(`/api/leads/${lead.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) throw new Error();
      const data = await res.json();
      const company = lead.hospital || "l'établissement";
      toast.success(propagate ? `Lead mis à jour + tous les leads de ${company}` : "Lead mis à jour");
      setOpen(false);
      router.refresh();
    } catch {
      toast.error("Erreur lors de la mise à jour");
    } finally {
      setLoading(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <button
          type="button"
          onClick={(e) => e.stopPropagation()}
          className="rounded p-1 opacity-0 group-hover:opacity-100 transition-opacity hover:bg-black/10"
          title="Modifier"
        >
          <Pencil className="h-3.5 w-3.5 text-muted-foreground" />
        </button>
      </DialogTrigger>
      <DialogContent className="max-w-lg" onClick={(e) => e.stopPropagation()}>
        <DialogHeader>
          <DialogTitle>Modifier le lead</DialogTitle>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>Prénom</Label>
              <Input value={form.firstName} onChange={field("firstName")} />
            </div>
            <div className="space-y-1.5">
              <Label>Nom</Label>
              <Input value={form.lastName} onChange={field("lastName")} />
            </div>
            <div className="space-y-1.5">
              <Label>Email</Label>
              <Input type="email" value={form.email} onChange={field("email")} />
            </div>
            <div className="space-y-1.5">
              <Label>Téléphone</Label>
              <Input value={form.phone} onChange={field("phone")} />
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label>Société / Établissement</Label>
              <Input value={form.hospital} onChange={field("hospital")} placeholder="Nom de la société…" />
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label>Spécialité / Département</Label>
              <Input value={form.specialty} onChange={field("specialty")} placeholder="Marketing, Engineering…" />
            </div>
            <div className="space-y-1.5">
              <Label>Ville</Label>
              <Input value={form.city} onChange={field("city")} />
            </div>
            <div className="space-y-1.5">
              <Label>Région</Label>
              <Input value={form.region} onChange={field("region")} />
            </div>
            <div className="space-y-1.5">
              <Label>Statut</Label>
              <Select value={form.status} onValueChange={(v) => setForm((f) => ({ ...f, status: v }))}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {LEAD_STATUSES.map((s) => (
                    <SelectItem key={s} value={s}>{LEAD_STATUS_META[s].label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Score (0-100)</Label>
              <Input type="number" min={0} max={100} value={form.score} onChange={field("score")} placeholder="—" />
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label>LinkedIn URL</Label>
              <Input value={form.linkedinUrl} onChange={field("linkedinUrl")} placeholder="https://linkedin.com/in/…" />
            </div>
          </div>

          {/* Propagate to company */}
          {(lead.hospital || lead.companyId) && (
            <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-black/5 bg-black/[0.02] px-3 py-2.5 text-sm hover:border-gold-500/20 transition-colors">
              <input
                type="checkbox"
                className="mt-0.5 h-4 w-4 rounded accent-gold-500"
                checked={propagate}
                onChange={(e) => setPropagate(e.target.checked)}
              />
              <div>
                <p className="font-medium text-xs">Appliquer le statut à toute l'entreprise</p>
                <p className="text-[11px] text-muted-foreground">
                  Tous les leads de <span className="text-gold-600">{lead.hospital ?? "cet établissement"}</span> passeront au même statut
                </p>
              </div>
            </label>
          )}

          <DialogFooter className="flex-row items-center justify-between pt-1">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="text-destructive hover:text-destructive"
              disabled={loading}
              onClick={deleteLead}
            >
              <Trash2 className="h-3.5 w-3.5 mr-1" /> Supprimer
            </Button>
            <div className="flex gap-2">
              <Button type="button" variant="ghost" size="sm" onClick={() => setOpen(false)}>
                Annuler
              </Button>
              <Button type="submit" size="sm" disabled={loading}>
                {loading ? "Enregistrement…" : "Enregistrer"}
              </Button>
            </div>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
