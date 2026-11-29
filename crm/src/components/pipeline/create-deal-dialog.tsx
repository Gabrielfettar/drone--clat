"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus, Loader2, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter,
} from "@/components/ui/dialog";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { DEAL_STAGES, DEAL_STAGE_META } from "@/lib/constants";

type LeadOption = { id: string; firstName: string; lastName: string; specialty?: string | null };

export function CreateDealButton({ canCreate }: { canCreate: boolean }) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [loading, setLoading] = React.useState(false);
  const [search, setSearch] = React.useState("");
  const [leads, setLeads] = React.useState<LeadOption[]>([]);
  const [leadId, setLeadId] = React.useState<string>("");
  const [form, setForm] = React.useState({
    title: "",
    value: "10000",
    stage: "DISCOVERY",
    probability: "20",
    expectedCloseAt: "",
  });

  React.useEffect(() => {
    if (!open) return;
    const t = setTimeout(async () => {
      try {
        const res = await fetch(`/api/leads?q=${encodeURIComponent(search)}&limit=20`);
        const json = await res.json();
        setLeads(json.leads ?? []);
      } catch {
        /* ignore */
      }
    }, 200);
    return () => clearTimeout(t);
  }, [open, search]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!form.title.trim()) {
      toast.error("Titre requis");
      return;
    }
    setLoading(true);
    try {
      const res = await fetch("/api/deals", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: form.title,
          value: Number(form.value) || 0,
          stage: form.stage,
          probability: Number(form.probability) || 20,
          expectedCloseAt: form.expectedCloseAt ? new Date(form.expectedCloseAt).toISOString() : null,
          leadId: leadId || null,
        }),
      });
      if (!res.ok) throw new Error();
      toast.success("Deal créé");
      setOpen(false);
      setForm({ title: "", value: "10000", stage: "DISCOVERY", probability: "20", expectedCloseAt: "" });
      setLeadId("");
      router.refresh();
    } catch {
      toast.error("Erreur");
    } finally {
      setLoading(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button disabled={!canCreate}>
          <Plus className="h-4 w-4" /> Nouveau deal
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Nouveau deal</DialogTitle>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-3">
          <div className="space-y-1.5">
            <Label>Titre *</Label>
            <Input
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              placeholder="Partenariat Hôpital Necker — Cardio"
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>Valeur (€)</Label>
              <Input
                type="number"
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
              <Select value={form.stage} onValueChange={(v) => setForm({ ...form, stage: v })}>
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

          <div className="space-y-1.5">
            <Label>Lead associé</Label>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Rechercher un prospect…"
                className="pl-8"
              />
            </div>
            {leads.length > 0 && (
              <div className="max-h-44 overflow-y-auto rounded-md border border-black/5 bg-black/[0.02]">
                {leads.map((l) => (
                  <button
                    type="button"
                    key={l.id}
                    onClick={() => {
                      setLeadId(l.id);
                      setSearch(`${l.firstName} ${l.lastName}`);
                    }}
                    className={`flex w-full items-center justify-between px-3 py-1.5 text-left text-sm transition-colors ${
                      leadId === l.id ? "bg-gold-500/10 text-gold-700" : "hover:bg-black/[0.04]"
                    }`}
                  >
                    <span>{l.firstName} {l.lastName}</span>
                    <span className="text-xs text-muted-foreground">{l.specialty ?? "—"}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <DialogFooter>
            <Button type="submit" disabled={loading}>
              {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              Créer
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
