"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Linkedin, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { GuidanceField } from "@/components/ai/guidance-field";

/** Downloads a Linked Helper CSV for the prospects matching the current page filters,
 *  enriching missing LinkedIn urls via Google CSE on the way. */
export function LinkedInExport() {
  const params = useSearchParams();
  const [open, setOpen] = useState(false);
  const [count, setCount] = useState(25);
  const [guidance, setGuidance] = useState("");
  const [loading, setLoading] = useState(false);

  async function run() {
    setLoading(true);
    try {
      const sp = new URLSearchParams(params.toString());
      sp.set("count", String(count));
      const res = await fetch(`/api/leads/linkedin-export?${sp}`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ guidance: guidance.trim() || undefined }),
      });
      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        throw new Error(j.error || `Erreur ${res.status}`);
      }
      const blob = await res.blob();
      const name = res.headers.get("Content-Disposition")?.match(/filename="([^"]+)"/)?.[1] ?? "linkedin.csv";
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = name;
      a.click();
      URL.revokeObjectURL(a.href);
      const searched = res.headers.get("X-Export-Searched");
      const quota = res.headers.get("X-Export-Quota-Hit") === "1";
      toast.success(`${name} téléchargé`, {
        description: `${searched} profil(s) recherché(s) pendant l'export.${quota ? " Quota Google du jour atteint — relance demain pour la suite." : ""}`,
      });
      setOpen(false);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Export impossible");
    } finally {
      setLoading(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(v) => !loading && setOpen(v)}>
      <DialogTrigger asChild>
        <Button variant="outline" title="CSV Linked Helper : enrichit LinkedIn + rédige les messages pour les prospects filtrés">
          <Linkedin className="h-4 w-4" /> Export LinkedIn
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Export LinkedIn (Linked Helper)</DialogTitle>
          <DialogDescription>Prospects de la liste filtrée : URL LinkedIn trouvée si besoin, puis note d’invitation et 2 messages rédigés par Claude pour chacun.</DialogDescription>
        </DialogHeader>
        <label className="flex items-center gap-2 text-sm">
          Nombre de prospects
          <input
            type="number" min={1} max={60} value={count}
            onChange={(e) => setCount(Math.min(60, Math.max(1, Number(e.target.value) || 1)))}
            className="h-9 w-20 rounded-md border bg-background px-2 text-sm"
          />
        </label>
        <GuidanceField value={guidance} onChange={setGuidance} placeholder="Pour tous les messages : ex. parler de l’entretien des toitures de copropriété, proposer un rapport photo gratuit, ton plus décontracté, invitation à un webinar jeudi…" />
        <Button onClick={run} disabled={loading}>{loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Linkedin className="h-4 w-4" />} {loading ? "Export en cours…" : "Exporter"}</Button>
      </DialogContent>
    </Dialog>
  );
}
