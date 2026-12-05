"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { selectClass } from "@/components/leads/edit-property-dialog";

/** Choix du drone d'un chantier (contrôle de ses documents à la date du vol). */
export function DroneSelect({ interventionId, value, drones, disabled }: { interventionId: string; value: string | null; drones: { id: string; name: string; status: string }[]; disabled?: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = React.useState(false);
  const change = async (droneId: string) => {
    setBusy(true);
    const res = await fetch(`/api/interventions/${interventionId}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ droneId: droneId || null }) });
    setBusy(false);
    if (!res.ok) return toast.error("Enregistrement impossible");
    toast.success(droneId ? "Drone affecté au chantier" : "Drone retiré");
    router.refresh();
  };
  return (
    <select aria-label="Drone du chantier" className={selectClass} value={value ?? ""} disabled={busy || disabled} onChange={(e) => change(e.target.value)}>
      <option value="">Aucun drone choisi</option>
      {drones.map((d) => <option key={d.id} value={d.id}>{d.name}{d.status !== "ACTIVE" ? " (hors service)" : ""}</option>)}
    </select>
  );
}
