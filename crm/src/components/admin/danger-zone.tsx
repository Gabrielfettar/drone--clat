"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, Loader2, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader,
  DialogTitle, DialogTrigger,
} from "@/components/ui/dialog";

export function DangerZoneCard() {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [confirm, setConfirm] = React.useState("");
  const [loading, setLoading] = React.useState(false);

  const onWipe = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/wipe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirm: "WIPE" }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error ?? "Échec");
        return;
      }
      const total =
        (data.deleted?.leads ?? 0) +
        (data.deleted?.companies ?? 0) +
        (data.deleted?.deals ?? 0) +
        (data.deleted?.calls ?? 0) +
        (data.deleted?.tasks ?? 0) +
        (data.deleted?.campaigns ?? 0);
      toast.success(`Données effacées (${total} entités supprimées). Workspace remis à zéro.`);
      setOpen(false);
      setConfirm("");
      router.refresh();
    } catch {
      toast.error("Erreur réseau");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="rounded-xl border border-rose-500/30 bg-rose-500/[0.04] p-5">
      <div className="flex items-start gap-3">
        <div className="rounded-lg bg-rose-500/15 p-2 ring-1 ring-rose-500/30">
          <AlertTriangle className="h-5 w-5 text-rose-700" />
        </div>
        <div className="flex-1">
          <h3 className="font-medium text-rose-700">Zone dangereuse</h3>
          <p className="mt-1 text-sm text-muted-foreground">
            Supprime définitivement <strong>tous les leads, companies, deals, calls, tasks,
            campagnes et logs d'activité</strong>. Les utilisateurs (toi inclus) ne sont pas affectés.
          </p>
          <p className="mt-1 text-xs text-rose-700/80">
            ⚠️ Action irréversible. Utilise-la avant d'importer ta première vraie base.
          </p>
        </div>
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogTrigger asChild>
          <Button variant="destructive" className="mt-4">
            <Trash2 className="h-4 w-4" /> Effacer toutes les données
          </Button>
        </DialogTrigger>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Confirmer la suppression définitive</DialogTitle>
            <DialogDescription>
              Cela va vider toute la base business du workspace. Les utilisateurs et tes accès
              restent intacts.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">
              Pour confirmer, tape <code className="rounded bg-black/30 px-1.5 py-0.5">WIPE</code> ci-dessous :
            </p>
            <Input
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              placeholder="WIPE"
              autoFocus
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>
              Annuler
            </Button>
            <Button
              variant="destructive"
              disabled={confirm !== "WIPE" || loading}
              onClick={onWipe}
            >
              {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
              Tout supprimer
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
