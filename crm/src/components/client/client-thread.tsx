"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";

export type ThreadMessage = { id: string; from: "client" | "team"; author: string | null; text: string; at: string };

/** Fil de messages client ↔ équipe. `side` : qui écrit depuis cet écran. */
export function ClientThread({ messages, endpoint, side, placeholder }: { messages: ThreadMessage[]; endpoint: string; side: "client" | "team"; placeholder?: string }) {
  const router = useRouter();
  const [text, setText] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const send = async () => {
    if (text.trim().length < 2) return;
    setBusy(true);
    const res = await fetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text }) });
    const json = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) return toast.error(json.error ?? "Envoi impossible");
    setText("");
    toast.success(side === "client" ? "Message envoyé à l'équipe" : "Réponse visible dans l'espace client");
    router.refresh();
  };
  return (
    <div className="space-y-3">
      <div className="max-h-[420px] space-y-2 overflow-y-auto pr-1">
        {messages.length === 0 && <p className="text-sm text-muted-foreground">{side === "client" ? "Une question, une date à changer, une autre toiture à traiter ? Écrivez-nous ici." : "Aucun message de l'espace client."}</p>}
        {messages.map((m) => {
          const mine = m.from === side;
          return (
            <div key={m.id} className={`flex ${mine ? "justify-end" : "justify-start"}`}>
              <div className={`max-w-[85%] rounded-2xl px-3.5 py-2 text-sm ${mine ? "rounded-br-sm bg-navy-900 text-white" : "rounded-bl-sm bg-black/[0.05]"}`}>
                <p className="whitespace-pre-wrap">{m.text}</p>
                <p className={`mt-1 text-[10px] ${mine ? "text-navy-200" : "text-muted-foreground"}`}>{m.from === "team" ? (m.author ?? "Équipe Drone Éclat") : (m.author ?? "Client")} · {new Date(m.at).toLocaleString("fr-FR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</p>
              </div>
            </div>
          );
        })}
      </div>
      <div className="flex items-end gap-2">
        <Textarea value={text} onChange={(e) => setText(e.target.value)} rows={2} maxLength={4000} placeholder={placeholder ?? "Votre message"} className="min-h-[44px]" />
        <Button onClick={send} disabled={busy || text.trim().length < 2} aria-label="Envoyer">{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}</Button>
      </div>
    </div>
  );
}
