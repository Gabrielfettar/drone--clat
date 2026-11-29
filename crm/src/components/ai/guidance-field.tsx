"use client";

import { MessageSquareText } from "lucide-react";
import { Textarea } from "@/components/ui/textarea";
import { GUIDANCE_MAX } from "@/lib/guidance";

/** Optional context / instructions given to Claude right before a generation. */
export function GuidanceField({ value, onChange, placeholder, rows = 3 }: { value: string; onChange: (v: string) => void; placeholder?: string; rows?: number }) {
  return (
    <div className="space-y-1">
      <label className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
        <MessageSquareText className="h-3.5 w-3.5" /> Contexte / consignes pour Claude <span className="font-normal">(facultatif — prioritaire sur ses choix)</span>
      </label>
      <Textarea
        rows={rows}
        value={value}
        maxLength={GUIDANCE_MAX}
        onChange={(e) => onChange(e.target.value)}
        className="max-h-[50vh] resize-y"
        placeholder={placeholder ?? "Ex. : rester bref, proposer plutôt jeudi, ne pas parler de prix, joindre le Kbis, il connaît déjà Gabriel…"}
      />
      {value.length > 2000 && (
        <p className="text-right text-[11px] text-muted-foreground">{value.length.toLocaleString("fr-FR")} / {GUIDANCE_MAX.toLocaleString("fr-FR")} caractères</p>
      )}
    </div>
  );
}
