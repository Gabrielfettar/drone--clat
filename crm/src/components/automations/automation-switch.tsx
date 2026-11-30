"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Switch } from "@/components/ui/switch";

export function AutomationSwitch({ id, enabled, disabled, label }: { id: string; enabled: boolean; disabled?: boolean; label: string }) {
  const router = useRouter();
  const [on, setOn] = useState(enabled);
  const [pending, start] = useTransition();

  const change = async (next: boolean) => {
    setOn(next);
    try {
      const res = await fetch("/api/automations", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, enabled: next }) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "Modification impossible");
      toast.success(next ? "Automatisation activée" : "Automatisation coupée");
      start(() => router.refresh());
    } catch (e) {
      setOn(!next);
      toast.error((e as Error).message);
    }
  };

  return <Switch checked={on} onCheckedChange={change} disabled={disabled || pending} aria-label={label} />;
}
