"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { FilePlus2, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";

/** Crée un brouillon de devis prérempli depuis la fiche prospect, puis ouvre l'éditeur. */
export function CreateQuoteButton({ leadId, size = "sm" }: { leadId: string; size?: "sm" | "default" }) {
  const router = useRouter();
  const [busy, setBusy] = React.useState(false);
  async function create() {
    setBusy(true);
    try {
      const res = await fetch("/api/quotes", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ leadId }) });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error || "Création impossible");
      toast.success(`Devis ${j.number} créé`);
      router.push(`/quotes/${j.id}`);
    } catch (e) {
      toast.error((e as Error).message);
      setBusy(false);
    }
  }
  return (
    <Button size={size} onClick={create} disabled={busy}>
      {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <FilePlus2 className="h-4 w-4" />} Créer un devis
    </Button>
  );
}
