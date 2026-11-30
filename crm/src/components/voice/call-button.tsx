"use client";

import { Phone, PhoneCall } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useVoice, type CallTarget } from "@/components/voice/voice-provider";

/** Bouton « Appeler » : lance l'appel dans le CRM (ou le téléphone de l'appareil si la téléphonie n'est pas branchée). */
export function CallButton({ target, size = "sm", label = "Appeler", variant = "default" }: { target: CallTarget; size?: "sm" | "default" | "icon"; label?: string; variant?: "default" | "outline" | "ghost" }) {
  const v = useVoice();
  if (!target.phone) return null;
  if (!v?.enabled) {
    return <Button asChild size={size} variant="outline"><a href={`tel:${target.phone}`} title="Téléphonie du CRM non branchée : appel avec ton téléphone"><Phone className="h-4 w-4" />{size !== "icon" && ` ${label}`}</a></Button>;
  }
  return (
    <Button size={size} variant={variant} disabled={v.phase !== "idle"} onClick={() => v.call(target)} title={`Appeler ${target.phone} depuis le CRM`}>
      <Phone className="h-4 w-4" />{size !== "icon" && ` ${label}`}
    </Button>
  );
}

/** Lance une session : les prospects sont appelés l'un après l'autre, avec qualification entre chaque. */
export function CallSessionButton({ targets, label = "Appeler cette liste" }: { targets: CallTarget[]; label?: string }) {
  const v = useVoice();
  const n = targets.filter((t) => t.phone).length;
  if (!v?.enabled || n === 0) return null;
  return (
    <Button size="sm" onClick={() => v.startSession(targets)} disabled={v.phase !== "idle"}>
      <PhoneCall className="h-4 w-4" /> {label} ({n})
    </Button>
  );
}
