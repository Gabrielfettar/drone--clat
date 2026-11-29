"use client";

import * as React from "react";
import { toast } from "sonner";
import { Loader2, PhoneOutgoing } from "lucide-react";
import { Button } from "@/components/ui/button";

/** Envoie une liste de prospects (avec téléphone) au dialer, qui les appelle. */
export function SendToDialerButton({ leadIds, label = "Appeler avec le dialer", name }: { leadIds: string[]; label?: string; name?: string }) {
  const [busy, setBusy] = React.useState(false);
  const send = async () => {
    if (!leadIds.length) return toast.error("Aucun prospect avec téléphone dans cette liste");
    setBusy(true);
    const res = await fetch("/api/dialer/batches", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ leadIds, name }) });
    const json = await res.json().catch(() => ({}));
    setBusy(false);
    if (res.status === 503) return toast.error("Dialer non relié : réglez DIALER_URL et CRM_DIALER_SECRET");
    if (!res.ok) return toast.error(json.error ?? "Envoi au dialer impossible");
    toast.success(`${json.sent} numéro(s) envoyés au dialer${json.skipped ? ` · ${json.skipped} sans téléphone` : ""}`);
  };
  return (
    <Button variant="outline" onClick={send} disabled={busy}>
      {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <PhoneOutgoing className="h-4 w-4" />} {label}
    </Button>
  );
}
