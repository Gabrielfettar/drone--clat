"use client";

import * as React from "react";
import { Loader2, Save } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function ReviewSettingsForm({ initial }: { initial: string }) {
  const [url, setUrl] = React.useState(initial);
  const [saving, setSaving] = React.useState(false);
  async function save(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/settings/reviews", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ googleReviewUrl: url.trim() || null }) });
      const json = await res.json().catch(() => null);
      if (!res.ok) throw new Error(json?.error ?? "Erreur");
      toast.success(url.trim() ? "Lien d'avis enregistré" : "Lien d'avis retiré");
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setSaving(false);
    }
  }
  return (
    <form onSubmit={save} className="space-y-3 rounded-lg border bg-card p-4">
      <label className="block space-y-1 text-sm">
        <span className="font-medium">Lien « Demander des avis » de la fiche Google</span>
        <Input type="url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://g.page/r/…/review" />
      </label>
      <div className="flex items-center gap-3">
        <Button type="submit" size="sm" disabled={saving}>{saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} Enregistrer</Button>
        {url && <a href={url} target="_blank" rel="noreferrer" className="text-xs text-sky-700">Tester le lien</a>}
      </div>
    </form>
  );
}
