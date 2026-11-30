"use client";
import * as React from "react";

/** Formulaire d'acceptation ou de refus, sur la page publique du devis. */
export function PublicQuoteResponse({ token, clientName }: { token: string; clientName: string }) {
  const [mode, setMode] = React.useState<"accept" | "decline">("accept");
  const [name, setName] = React.useState(clientName);
  const [consent, setConsent] = React.useState(false);
  const [reason, setReason] = React.useState("");
  const [state, setState] = React.useState<{ s: "idle" | "busy" | "done" | "error"; msg?: string; status?: string }>({ s: "idle" });

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setState({ s: "busy" });
    try {
      const res = await fetch(`/api/public/quotes/${token}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(mode === "accept" ? { action: "accept", name, consent: true } : { action: "decline", reason: reason || undefined }),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.issues?.[0] || j.error || "Envoi impossible, réessayez.");
      setState({ s: "done", status: j.status });
    } catch (err) {
      setState({ s: "error", msg: (err as Error).message });
    }
  }

  if (state.s === "done") {
    return state.status === "ACCEPTED" ? (
      <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-5 text-emerald-900">
        <p className="text-lg font-semibold">Merci, votre accord est bien enregistré.</p>
        <p className="mt-1 text-sm">Nous vous contactons rapidement pour fixer la date d'intervention, selon la météo. Vous pouvez télécharger le devis signé ci-dessus.</p>
      </div>
    ) : (
      <div className="rounded-xl border border-slate-200 bg-slate-50 p-5 text-slate-800">
        <p className="text-lg font-semibold">Votre réponse est bien enregistrée.</p>
        <p className="mt-1 text-sm">Merci de nous avoir répondu. N'hésitez pas à revenir vers nous si votre projet évolue.</p>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="space-y-4 rounded-xl border border-slate-200 bg-white p-5">
      <div className="flex gap-2 text-sm">
        <button type="button" onClick={() => setMode("accept")} className={`rounded-full px-4 py-1.5 font-medium ${mode === "accept" ? "bg-[#0071c2] text-white" : "border border-slate-300 text-slate-700"}`}>J'accepte le devis</button>
        <button type="button" onClick={() => setMode("decline")} className={`rounded-full px-4 py-1.5 font-medium ${mode === "decline" ? "bg-slate-800 text-white" : "border border-slate-300 text-slate-700"}`}>Je refuse</button>
      </div>
      {mode === "accept" ? (
        <>
          <label className="block text-sm">
            <span className="font-medium text-slate-800">Votre nom et prénom</span>
            <input required minLength={2} value={name} onChange={(e) => setName(e.target.value)} className="mt-1 h-11 w-full rounded-lg border border-slate-400 px-3 text-base text-slate-900" />
          </label>
          <label className="flex items-start gap-3 text-sm text-slate-700">
            <input type="checkbox" required checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-0.5 h-5 w-5" />
            <span>Bon pour accord. J'ai lu le devis et ses conditions, et j'accepte les prestations et le montant indiqués.</span>
          </label>
          <button disabled={state.s === "busy" || !consent || name.trim().length < 2} className="h-12 w-full rounded-lg bg-[#0071c2] font-semibold text-white disabled:opacity-50">
            {state.s === "busy" ? "Enregistrement…" : "Valider mon accord"}
          </button>
        </>
      ) : (
        <>
          <label className="block text-sm">
            <span className="font-medium text-slate-800">Pouvez-vous nous dire pourquoi ? (facultatif)</span>
            <textarea rows={3} value={reason} onChange={(e) => setReason(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-400 p-3 text-base text-slate-900" />
          </label>
          <button disabled={state.s === "busy"} className="h-12 w-full rounded-lg bg-slate-800 font-semibold text-white disabled:opacity-50">{state.s === "busy" ? "Envoi…" : "Envoyer ma réponse"}</button>
        </>
      )}
      {state.s === "error" && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{state.msg}</p>}
    </form>
  );
}
