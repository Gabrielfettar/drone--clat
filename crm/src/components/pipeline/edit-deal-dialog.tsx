"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2, Pencil, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter,
} from "@/components/ui/dialog";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { DEAL_STAGES, DEAL_STAGE_META } from "@/lib/constants";
import type { DealStage } from "@prisma/client";

type Deal = {
  id: string;
  title: string;
  value: number;
  stage: DealStage;
  probability: number;
  expectedCloseAt?: string | Date | null;
  notes?: string | null;
};

function toDateInput(v?: string | Date | null): string {
  if (!v) return "";
  const d = new Date(v);
  return isNaN(d.getTime()) ? "" : d.toISOString().slice(0, 10);
}

export function EditDealDialog({
  deal,
  onUpdated,
}: {
  deal: Deal;
  onUpdated?: (updated: Deal) => void;
}) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [loading, setLoading] = React.useState(false);
  const [form, setForm] = React.useState({
    title: deal.title,
    value: String(deal.value),
    stage: deal.stage,
    probability: String(deal.probability),
    expectedCloseAt: toDateInput(deal.expectedCloseAt),
  });

  React.useEffect(() => {
    if (open) {
      setForm({
        title: deal.title,
        value: String(deal.value),
        stage: deal.stage,
        probability: String(deal.probability),
        expectedCloseAt: toDateInput(deal.expectedCloseAt),
      });
    }
  }, [open, deal]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!form.title.trim()) { toast.error("Titre requis"); return; }
    setLoading(true);
    try {
      const res = await fetch(`/api/deals/${deal.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: form.title,
          value: Number(form.value) || 0,
          stage: form.stage,
          probability: Number(form.probability),
          expectedCloseAt: form.expectedCloseAt || null,
        }),
      });
      if (!res.ok) throw new Error();
      const updated = await res.json();
      toast.success("Deal mis à jour");
      setOpen(false);
      onUpdated?.(updated);
      router.refresh();
    } catch {
      toast.error("Erreur lors de la mise à jour");
    } finally {
      setLoading(false);
    }
  }

  async function deleteDeal() {
    try {
      const res = await fetch(`/api/deals/${deal.id}`, { method: "DELETE" });
      if (!res.ok) throw new Error();
      toast.success("Deal supprimé");
      setOpen(false);
      router.refresh();
    } catch {
      toast.error("Erreur lors de la suppression");
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <button
          type="button"
          onClick={(e) => e.stopPropagation()}
          className="rounded p-1 transition-colors hover:bg-black/10"
          title="Modifier"
        >
          <Pencil className="h-3 w-3 text-muted-foreground" />
        </button>
      </DialogTrigger>
      <DialogContent className="max-w-lg" onClick={(e) => e.stopPropagation()}>
        <DialogHeader>
          <DialogTitle>Modifier le deal</DialogTitle>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-3">
          <div className="space-y-1.5">
            <Label>Titre *</Label>
            <Input
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>Valeur (€)</Label>
              <Input
                type="number"
                min={0}
                value={form.value}
                onChange={(e) => setForm({ ...form, value: e.target.value })}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Probabilité (%)</Label>
              <Input
                type="number"
                min={0}
                max={100}
                value={form.probability}
                onChange={(e) => setForm({ ...form, probability: e.target.value })}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Stage</Label>
              <Select value={form.stage} onValueChange={(v) => setForm({ ...form, stage: v as DealStage })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {DEAL_STAGES.map((s) => (
                    <SelectItem key={s} value={s}>{DEAL_STAGE_META[s].label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Close prévu</Label>
              <Input
                type="date"
                value={form.expectedCloseAt}
                onChange={(e) => setForm({ ...form, expectedCloseAt: e.target.value })}
              />
            </div>
          </div>

          <DialogFooter className="flex-row justify-between pt-1">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="text-destructive hover:text-destructive"
              onClick={() => {
                if (window.confirm(`Supprimer le deal "${deal.title}" ? Cette action est irréversible.`)) {
                  deleteDeal();
                }
              }}
            >
              <Trash2 className="h-3.5 w-3.5 mr-1" /> Supprimer
            </Button>

            <Button type="submit" disabled={loading}>
              {loading ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : null}
              Enregistrer
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
