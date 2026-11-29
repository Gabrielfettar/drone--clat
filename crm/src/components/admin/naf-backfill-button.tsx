"use client";

import * as React from "react";
import { Database } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";

export function NafBackfillButton() {
  const [loading, setLoading] = React.useState(false);

  async function run() {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/backfill-naf-sectors", { method: "POST" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Échec du rattrapage");
      toast.success(`${data.updated} entreprises classifiées sur ${data.scanned} scannées.`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Erreur inattendue");
    } finally {
      setLoading(false);
    }
  }

  return (
    <Button variant="outline" onClick={run} disabled={loading}>
      <Database className="h-4 w-4" />
      {loading ? "Classification en cours…" : "Classer les secteurs NAF"}
    </Button>
  );
}
