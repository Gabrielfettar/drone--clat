"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Loader2, KanbanSquare } from "lucide-react";
import { toast } from "sonner";

const LABEL: Record<string, string> = {
  DISCOVERY: "Découverte", QUALIFIED: "Qualifié", PROPOSAL: "Proposition", NEGOTIATION: "Négociation", WON: "Gagné", LOST: "Perdu",
};

/** Recomputes the pipeline stage from what already exists on the lead (appointments, audits, program, dossier). */
export function SyncPipelineButton({ leadId }: { leadId: string }) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);

  async function run() {
    setLoading(true);
    try {
      const res = await fetch(`/api/leads/${leadId}/pipeline`, { method: "POST" });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error || `Erreur ${res.status}`);
      if (j.stage) toast.success(`Opportunité en « ${LABEL[j.stage] ?? j.stage} »`, { description: "Étape déduite des RDV, audits, programmes et dossiers existants." });
      else toast.message("Rien à synchroniser", { description: "Pas encore de RDV, audit ou dossier sur ce prospect." });
      router.refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Synchronisation impossible");
    } finally {
      setLoading(false);
    }
  }

  return (
    <Button variant="outline" size="sm" onClick={run} disabled={loading} title="Crée ou avance l'opportunité selon l'historique du prospect">
      {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <KanbanSquare className="h-4 w-4" />} Pipeline
    </Button>
  );
}
