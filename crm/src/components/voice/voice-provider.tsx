"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import type { Call, Device } from "@twilio/voice-sdk";
import { VoicePanel } from "@/components/voice/voice-panel";

export type CallTarget = { leadId: string; name: string; phone: string; company?: string | null };
export type CallPhase = "idle" | "connecting" | "ringing" | "in-call" | "ended";

type Ctx = {
  enabled: boolean;
  phase: CallPhase;
  target: CallTarget | null;
  callSid: string | null;
  startedAt: number | null;
  muted: boolean;
  queue: CallTarget[];
  call: (t: CallTarget) => Promise<void>;
  startSession: (list: CallTarget[]) => void;
  hangup: () => void;
  toggleMute: () => void;
  digits: (d: string) => void;
  finish: (next: boolean) => void;
  stopSession: () => void;
};

const VoiceContext = React.createContext<Ctx | null>(null);
export const useVoice = () => React.useContext(VoiceContext);

/**
 * Téléphone intégré au CRM : casque dans le navigateur (Twilio Voice), un appel à la fois,
 * et sessions d'appels qui enchaînent une liste de prospects après chaque qualification.
 */
export function VoiceProvider({ enabled, children }: { enabled: boolean; children: React.ReactNode }) {
  const router = useRouter();
  const device = React.useRef<Device | null>(null);
  const active = React.useRef<Call | null>(null);
  const [phase, setPhase] = React.useState<CallPhase>("idle");
  const [target, setTarget] = React.useState<CallTarget | null>(null);
  const [callSid, setCallSid] = React.useState<string | null>(null);
  const [startedAt, setStartedAt] = React.useState<number | null>(null);
  const [muted, setMuted] = React.useState(false);
  const [queue, setQueue] = React.useState<CallTarget[]>([]);
  const phaseRef = React.useRef<CallPhase>("idle");
  phaseRef.current = phase;
  const connectTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  /** Abandonne une connexion qui n'aboutit pas (réseau, pare-feu, Twilio injoignable) et libère le casque. */
  const abortConnecting = (message?: string) => {
    if (connectTimer.current) { clearTimeout(connectTimer.current); connectTimer.current = null; }
    try { device.current?.destroy(); } catch { /* déjà détruit */ }
    device.current = null; active.current = null;
    setPhase("idle"); setTarget(null); setCallSid(null); setStartedAt(null);
    if (message) toast.error(message, { description: "Vérifie ta connexion internet et que le micro est autorisé, puis réessaie." });
  };

  const fetchToken = async () => {
    const res = await fetch("/api/voice/token");
    const json = await res.json().catch(() => ({}));
    if (!res.ok || !json.token) throw new Error(json.error ?? "Téléphonie indisponible");
    return json.token as string;
  };

  const getDevice = async () => {
    if (device.current) return device.current;
    const { Device } = await import("@twilio/voice-sdk");
    const d = new Device(await fetchToken(), { codecPreferences: ["opus", "pcmu"] as never, closeProtection: "Un appel est en cours : quitter la page le coupera." });
    d.on("tokenWillExpire", async () => { try { d.updateToken(await fetchToken()); } catch { /* nouvel essai au prochain appel */ } });
    d.on("error", (e: { message?: string }) => console.error("[voice] device", e?.message));
    device.current = d;
    return d;
  };

  const call = async (t: CallTarget) => {
    if (!enabled) return;
    if (active.current) return void toast.error("Un appel est déjà en cours");
    setTarget(t); setPhase("connecting"); setCallSid(null); setStartedAt(null); setMuted(false);
    if (connectTimer.current) clearTimeout(connectTimer.current);
    connectTimer.current = setTimeout(() => { if (phaseRef.current === "connecting") abortConnecting("La téléphonie ne répond pas : appel annulé"); }, 20_000);
    try {
      const d = await getDevice();
      const c = await d.connect({ params: { leadId: t.leadId } });
      active.current = c;
      if (phaseRef.current === "idle") { c.disconnect(); return; } // annulé pendant la connexion
      const connected = () => { if (connectTimer.current) { clearTimeout(connectTimer.current); connectTimer.current = null; } };
      c.on("ringing", () => { connected(); setPhase("ringing"); });
      // answerOnBridge côté Twilio : « ringing » pendant la sonnerie, « accept » quand le prospect décroche
      c.on("accept", () => { connected(); setCallSid(c.parameters.CallSid ?? null); setStartedAt(Date.now()); setPhase("in-call"); });
      const end = () => { connected(); setCallSid((s) => s ?? c.parameters.CallSid ?? null); active.current = null; setPhase("ended"); };
      c.on("disconnect", end); c.on("cancel", end); c.on("reject", end);
      c.on("error", (e: { message?: string }) => { toast.error(`Appel interrompu : ${e?.message ?? "erreur"}`); end(); });
    } catch (e) {
      if (phaseRef.current === "idle") return; // déjà annulé
      abortConnecting();
      toast.error(e instanceof Error ? e.message : "Appel impossible", { description: "Vérifie que le micro est autorisé dans le navigateur." });
    }
  };

  const hangup = () => {
    // Rien n'a encore sonné : on annule tout de suite, sans attendre Twilio
    if (phaseRef.current === "connecting") return abortConnecting();
    active.current?.disconnect(); device.current?.disconnectAll();
  };
  const toggleMute = () => { if (active.current) { const m = !active.current.isMuted(); active.current.mute(m); setMuted(m); } };
  const digits = (d: string) => active.current?.sendDigits(d);

  /** Après qualification : ferme le panneau, et en session passe au suivant. */
  const finish = (next: boolean) => {
    setPhase("idle"); setTarget(null); setCallSid(null); setStartedAt(null);
    router.refresh();
    if (next && queue.length) {
      const [first, ...rest] = queue;
      setQueue(rest);
      void call(first);
    }
  };

  const startSession = (list: CallTarget[]) => {
    const withPhone = list.filter((t) => t.phone);
    if (!withPhone.length) return void toast.error("Aucun numéro à appeler dans cette liste");
    if (phase !== "idle") return void toast.error("Termine d’abord l’appel en cours");
    const [first, ...rest] = withPhone;
    setQueue(rest);
    toast.success(`Session d’appels : ${withPhone.length} prospect${withPhone.length > 1 ? "s" : ""}`);
    void call(first);
  };
  const stopSession = () => setQueue([]);

  React.useEffect(() => () => { if (connectTimer.current) clearTimeout(connectTimer.current); device.current?.destroy(); }, []);

  const value: Ctx = { enabled, phase, target, callSid, startedAt, muted, queue, call, startSession, hangup, toggleMute, digits, finish, stopSession };
  return (
    <VoiceContext.Provider value={value}>
      {children}
      {enabled && phase !== "idle" && <VoicePanel />}
    </VoiceContext.Provider>
  );
}
