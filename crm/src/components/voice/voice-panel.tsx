"use client";

import * as React from "react";
import Link from "next/link";
import { toast } from "sonner";
import { Loader2, Mic, MicOff, PhoneOff, Phone, SkipForward, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useVoice } from "@/components/voice/voice-provider";
import type { CallOutcome } from "@prisma/client";

const OUTCOMES: { value: CallOutcome; label: string; key: string }[] = [
  { value: "MEETING_BOOKED", label: "Visite / RDV pris", key: "1" },
  { value: "INTERESTED", label: "Intéressé, devis à faire", key: "2" },
  { value: "CALLBACK_SCHEDULED", label: "À rappeler", key: "3" },
  { value: "NOT_INTERESTED", label: "Pas intéressé", key: "4" },
  { value: "VOICEMAIL", label: "Messagerie", key: "5" },
  { value: "NO_ANSWER", label: "Pas de réponse", key: "6" },
  { value: "WRONG_NUMBER", label: "Faux numéro", key: "7" },
];

const clock = (s: number) => `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
const toIso = (v: string) => { const d = v ? new Date(v) : null; return d && !Number.isNaN(d.getTime()) ? d.toISOString() : null; };

/** Panneau d'appel flottant : état de l'appel, micro, raccrocher, notes, puis qualification. */
export function VoicePanel() {
  const v = useVoice()!;
  const [now, setNow] = React.useState(Date.now());
  const [notes, setNotes] = React.useState("");
  const [outcome, setOutcome] = React.useState<CallOutcome | null>(null);
  const [when, setWhen] = React.useState("");
  const [saving, setSaving] = React.useState(false);
  const leadId = v.target?.leadId;
  React.useEffect(() => { setNotes(""); setOutcome(null); setWhen(""); }, [leadId, v.callSid]);
  React.useEffect(() => {
    if (v.phase !== "in-call") return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [v.phase]);

  if (!v.target) return null;
  const live = v.phase === "connecting" || v.phase === "ringing" || v.phase === "in-call";
  const elapsed = v.startedAt ? Math.max(0, Math.round((now - v.startedAt) / 1000)) : 0;
  const needsDate = outcome === "MEETING_BOOKED" || outcome === "CALLBACK_SCHEDULED";

  const save = async (next: boolean) => {
    if (!outcome) return toast.error("Choisis l’issue de l’appel");
    setSaving(true);
    const res = await fetch("/api/voice/qualify", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ leadId, callSid: v.callSid, outcome, notes, ...(outcome === "MEETING_BOOKED" ? { rdvAt: toIso(when) } : {}), ...(outcome === "CALLBACK_SCHEDULED" ? { followUpAt: toIso(when) } : {}) }),
    });
    const json = await res.json().catch(() => ({}));
    setSaving(false);
    if (!res.ok) return toast.error(json.error ?? "Enregistrement impossible");
    toast.success("Appel enregistré sur la fiche");
    v.finish(next);
  };

  return (
    <div className="fixed bottom-4 right-4 z-50 w-[min(24rem,calc(100vw-2rem))] rounded-2xl border border-black/10 bg-card shadow-2xl">
      <div className={`flex items-center gap-3 rounded-t-2xl px-4 py-3 text-white ${v.phase === "in-call" ? "bg-emerald-600" : v.phase === "ended" ? "bg-navy-900" : "bg-gold-500"}`}>
        <Phone className="h-4 w-4 shrink-0" />
        <div className="min-w-0 flex-1">
          <Link href={`/leads/${v.target.leadId}`} className="block truncate text-sm font-semibold hover:underline">{v.target.name}</Link>
          <p className="truncate text-xs opacity-90">{[v.target.company, v.target.phone].filter(Boolean).join(" · ")}</p>
        </div>
        <span className="shrink-0 font-mono text-xs">
          {v.phase === "connecting" ? "Connexion…" : v.phase === "ringing" ? "Ça sonne…" : v.phase === "in-call" ? clock(elapsed) : "Terminé"}
        </span>
      </div>

      <div className="space-y-3 p-4">
        {live && (
          <div className="flex gap-2">
            <Button variant="outline" className="flex-1" onClick={v.toggleMute} disabled={v.phase !== "in-call"}>
              {v.muted ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />} {v.muted ? "Micro coupé" : "Micro"}
            </Button>
            <Button className="flex-1 bg-rose-600 hover:bg-rose-700" onClick={v.hangup}><PhoneOff className="h-4 w-4" /> {v.phase === "connecting" ? "Annuler" : "Raccrocher"}</Button>
          </div>
        )}
        <Textarea rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Notes pendant l’appel : besoin, surface, accès, disponibilités…" />

        {v.phase === "ended" && (
          <>
            <div className="grid grid-cols-2 gap-1.5">
              {OUTCOMES.map((o) => (
                <button key={o.value} type="button" onClick={() => setOutcome(o.value)}
                  className={`rounded-lg border px-2 py-1.5 text-left text-xs ${outcome === o.value ? "border-gold-500 bg-gold-500/15 font-medium" : "border-black/10 hover:bg-black/[0.04]"}`}>{o.label}</button>
              ))}
            </div>
            {needsDate && (
              <div className="space-y-1">
                <p className="text-[11px] text-muted-foreground">{outcome === "MEETING_BOOKED" ? "Date de la visite (laisse vide pour la fixer plus tard)" : "Quand rappeler (vide = demain)"}</p>
                <Input type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} />
              </div>
            )}
            <div className="flex gap-2">
              <Button className="flex-1" onClick={() => save(v.queue.length > 0)} disabled={saving}>
                {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : v.queue.length ? <SkipForward className="h-4 w-4" /> : null}
                {v.queue.length ? `Enregistrer et suivant (${v.queue.length})` : "Enregistrer"}
              </Button>
              {v.queue.length > 0 && <Button variant="outline" onClick={() => { v.stopSession(); void save(false); }} disabled={saving}>Arrêter</Button>}
              {v.queue.length === 0 && <Button variant="ghost" size="icon" title="Fermer sans qualifier" onClick={() => v.finish(false)}><X className="h-4 w-4" /></Button>}
            </div>
          </>
        )}
        {live && v.queue.length > 0 && <p className="text-[11px] text-muted-foreground">Session d’appels : encore {v.queue.length} après celui-ci.</p>}
      </div>
    </div>
  );
}
