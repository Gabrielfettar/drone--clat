"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { FRENCH_REGIONS } from "@/lib/constants";

export function CompanyForm() {
  const router = useRouter();
  const [loading, setLoading] = React.useState(false);
  const [form, setForm] = React.useState({
    name: "",
    sector: "",
    industry: "",
    website: "",
    linkedinUrl: "",
    description: "",
    city: "",
    region: "",
    staffCount: "",
    acquisitionPotential: "MEDIUM",
    estimatedBudget: "",
  });

  const update = (k: keyof typeof form, v: string) => setForm((f) => ({ ...f, [k]: v }));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!form.name.trim()) {
      toast.error("Nom requis");
      return;
    }
    setLoading(true);
    try {
      const payload: any = { ...form };
      if (payload.staffCount) payload.staffCount = Number(payload.staffCount);
      else delete payload.staffCount;
      if (payload.estimatedBudget) payload.estimatedBudget = Number(payload.estimatedBudget);
      else delete payload.estimatedBudget;

      const res = await fetch("/api/companies", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok) throw new Error();
      const json = await res.json();
      toast.success("Établissement créé");
      router.push(`/companies/${json.id}`);
      router.refresh();
    } catch {
      toast.error("Erreur");
    } finally {
      setLoading(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-5">
      <Field label="Nom *">
        <Input value={form.name} onChange={(e) => update("name", e.target.value)} placeholder="Nom de l’entreprise" />
      </Field>

      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Secteur">
          <Input value={form.sector} onChange={(e) => update("sector", e.target.value)} placeholder="Cardiologie" />
        </Field>
        <Field label="Industrie">
          <Input value={form.industry} onChange={(e) => update("industry", e.target.value)} placeholder="Santé" />
        </Field>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Website">
          <Input value={form.website} onChange={(e) => update("website", e.target.value)} placeholder="https://…" />
        </Field>
        <Field label="LinkedIn">
          <Input value={form.linkedinUrl} onChange={(e) => update("linkedinUrl", e.target.value)} placeholder="https://linkedin.com/company/…" />
        </Field>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Ville">
          <Input value={form.city} onChange={(e) => update("city", e.target.value)} placeholder="Paris" />
        </Field>
        <Field label="Région">
          <Select value={form.region} onValueChange={(v) => update("region", v)}>
            <SelectTrigger><SelectValue placeholder="Région" /></SelectTrigger>
            <SelectContent>
              {FRENCH_REGIONS.map((r) => <SelectItem key={r} value={r}>{r}</SelectItem>)}
            </SelectContent>
          </Select>
        </Field>
        <Field label="Effectif">
          <Input type="number" value={form.staffCount} onChange={(e) => update("staffCount", e.target.value)} placeholder="50" />
        </Field>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Potentiel d'acquisition">
          <Select value={form.acquisitionPotential} onValueChange={(v) => update("acquisitionPotential", v)}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="LOW">Faible</SelectItem>
              <SelectItem value="MEDIUM">Moyen</SelectItem>
              <SelectItem value="HIGH">Élevé</SelectItem>
              <SelectItem value="VERY_HIGH">Très élevé</SelectItem>
            </SelectContent>
          </Select>
        </Field>
        <Field label="Budget estimé (€)">
          <Input type="number" value={form.estimatedBudget} onChange={(e) => update("estimatedBudget", e.target.value)} placeholder="120000" />
        </Field>
      </div>

      <Field label="Description">
        <Textarea rows={3} value={form.description} onChange={(e) => update("description", e.target.value)} placeholder="Quelques mots sur l'établissement…" />
      </Field>

      <div className="flex justify-end gap-2 pt-2">
        <Button type="button" variant="ghost" onClick={() => router.back()}>Annuler</Button>
        <Button type="submit" disabled={loading}>
          {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
          Créer
        </Button>
      </div>
    </form>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label>{label}</Label>
      {children}
    </div>
  );
}
