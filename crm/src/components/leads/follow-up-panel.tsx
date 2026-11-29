"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { CalendarClock, Loader2, Mail, RefreshCw, Send, Sparkles, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { GuidanceField } from "@/components/ai/guidance-field";

type FollowUp = { id: string; toEmail: string; subject: string; scheduledAt: string; status: string; sentAt: string | null; error: string | null };
type Draft = {
  to: string; subject: string; body: string;
  replyToMessageId: string | null; accountId: string | null;
  accounts: { id: string; label: string }[];
};

const STATUS_LABEL: Record<string, { label: string; cls: string }> = {
  SCHEDULED: { label: "Programmée", cls: "text-sky-700" },
  SENDING: { label: "Envoi en cours…", cls: "text-muted-foreground" },
  SENT: { label: "Envoyée", cls: "text-emerald-700" },
  FAILED: { label: "Échec d’envoi", cls: "text-rose-700" },
  CANCELLED: { label: "Annulée", cls: "text-muted-foreground" },
};

const fmt = (d: string) => new Date(d).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" });
const toLocalInput = (d: Date) => {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

/** Per-lead scheduled follow-ups: AI drafts, the user reviews, the scheduler sends at the chosen time. */
export function FollowUpPanel({ leadId, leadEmail, enabled }: { leadId: string; leadEmail: string | null; enabled: boolean }) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [loading, setLoading] = React.useState(false);
  const [sending, setSending] = React.useState(false);
  const [draft, setDraft] = React.useState<Draft | null>(null);
  const [guidance, setGuidance] = React.useState("");
  const [when, setWhen] = React.useState(() => toLocalInput(new Date(Date.now() + 3 * 86_400_000 + 3_600_000)));
  const [sendNow, setSendNow] = React.useState(false);

  const generate = async () => {
    setLoading(true);
    const res = await fetch(`/api/leads/${leadId}/follow-ups`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "draft", guidance: guidance.trim() || undefined }) });
    const json = await res.json().catch(() => ({}));
    setLoading(false);
    if (!res.ok) { toast.error(json.error ?? "Rédaction impossible"); return; }
    setDraft(json);
  };

  const save = async () => {
    if (!draft?.accountId) return toast.error("Connecte une boîte mail (Réglages → Boîtes mail)");
    const scheduledAt = sendNow ? null : new Date(when).toISOString();
    if (!sendNow && (!when || new Date(when).getTime() < Date.now() - 60_000)) return toast.error("Choisis une date de relance dans le futur");
    setSending(true);
    const res = await fetch(`/api/leads/${leadId}/follow-ups`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "create", accountId: draft.accountId, toEmail: draft.to, subject: draft.subject, body: draft.body, scheduledAt }),
    });
    const json = await res.json().catch(() => ({}));
    setSending(false);
    if (!res.ok) return toast.error(json.error ?? "Impossible");
    toast.success(sendNow ? `Relance envoyée à ${draft.to}` : `Relance programmée pour le ${fmt(scheduledAt!)}`, {
      description: sendNow
        ? (json.savedToSent ? `Copie dans « ${json.savedToSent} »` : "Pas de copie dans les envoyés")
        : "Elle partira automatiquement à l’heure choisie — annulable depuis la fiche prospect.",
    });
    setOpen(false); setDraft(null); setGuidance("");
    router.refresh();
  };

  if (!leadEmail) return <Button variant="outline" disabled title="Ce prospect n’a pas d’adresse email"><CalendarClock className="h-4 w-4" /> Relance programmée</Button>;

  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)} disabled={!enabled} title={enabled ? "Programmer une relance email pour ce prospect" : "IA non configurée"}>
        <CalendarClock className="h-4 w-4" /> Relance programmée
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Programmer une relance — {leadEmail}</DialogTitle>
            <DialogDescription>L’IA rédige la relance d’après tout l’historique du prospect. Tu la relis, tu choisis quand elle part — rien ne s’envoie sans ta validation.</DialogDescription>
          </DialogHeader>
          {loading ? (
            <div className="flex items-center justify-center gap-2 py-16 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" /> Rédaction de la relance…
            </div>
          ) : !draft ? (
            <div className="space-y-3">
              <GuidanceField value={guidance} onChange={setGuidance} rows={4} placeholder="Ex. : relancer sur le devis envoyé la semaine dernière, proposer un appel court, rester léger après deux relances…" />
              <Button onClick={generate} className="w-full"><Sparkles className="h-4 w-4" /> Générer la relance avec l’IA</Button>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label>À</Label>
                  <Input value={draft.to} disabled />
                </div>
                <div className="space-y-1">
                  <Label>Envoyer depuis</Label>
                  {draft.accounts.length ? (
                    <select className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm" value={draft.accountId ?? ""} onChange={(e) => setDraft({ ...draft, accountId: e.target.value, replyToMessageId: null })}>
                      {draft.accounts.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}
                    </select>
                  ) : <p className="pt-2 text-xs text-rose-600">Aucune boîte mail connectée à ton compte.</p>}
                </div>
              </div>
              <div className="space-y-1">
                <Label>Objet</Label>
                <Input value={draft.subject} onChange={(e) => setDraft({ ...draft, subject: e.target.value })} />
              </div>
              <div className="space-y-1">
                <Label>Message {draft.replyToMessageId && <span className="font-normal text-muted-foreground">— en réponse dans le fil existant</span>}</Label>
                <Textarea rows={10} value={draft.body} onChange={(e) => setDraft({ ...draft, body: e.target.value })} />
                <p className="text-xs text-muted-foreground">La signature de la boîte d’envoi est ajoutée automatiquement.</p>
              </div>
              <div className="space-y-2 rounded-lg border border-black/10 p-3">
                <label className="flex items-center gap-2 text-sm">
                  <input type="checkbox" checked={sendNow} onChange={(e) => setSendNow(e.target.checked)} />
                  Envoyer immédiatement
                </label>
                {!sendNow && (
                  <div className="space-y-1">
                    <Label className="text-xs">Partir le</Label>
                    <Input type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} />
                    <p className="text-xs text-muted-foreground">Heure de Paris. Le planificateur envoie dans les minutes qui suivent l’heure choisie.</p>
                  </div>
                )}
              </div>
              <GuidanceField value={guidance} onChange={setGuidance} rows={2} placeholder="Corriger avant « Régénérer » : plus court, autre angle…" />
              <div className="flex justify-between gap-2 pt-2">
                <Button variant="ghost" onClick={generate} disabled={loading || sending}><RefreshCw className="h-4 w-4" /> Régénérer</Button>
                <Button onClick={save} disabled={sending || !draft.accountId || !draft.body.trim()}>
                  {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : sendNow ? <Send className="h-4 w-4" /> : <CalendarClock className="h-4 w-4" />}
                  {sendNow ? " Envoyer maintenant" : " Programmer la relance"}
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

/** List of scheduled/sent follow-ups shown on the lead page. */
export function FollowUpList({ leadId, items }: { leadId: string; items: FollowUp[] }) {
  const router = useRouter();
  const [busy, setBusy] = React.useState<string | null>(null);

  const act = async (id: string, action: "cancel" | "send") => {
    setBusy(id);
    const res = await fetch(`/api/leads/${leadId}/follow-ups`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, id }) });
    const json = await res.json().catch(() => ({}));
    setBusy(null);
    if (!res.ok) return toast.error(json.error ?? "Impossible");
    toast.success(action === "cancel" ? "Relance annulée" : "Relance envoyée");
    router.refresh();
  };

  if (!items.length) return <p className="text-xs text-muted-foreground">Aucune relance programmée.</p>;
  return (
    <div className="space-y-2">
      {items.map((fu) => {
        const st = STATUS_LABEL[fu.status] ?? { label: fu.status, cls: "text-muted-foreground" };
        return (
          <div key={fu.id} className="rounded-lg border border-black/5 bg-black/[0.02] p-2.5">
            <div className="flex items-center justify-between gap-2">
              <p className="truncate text-sm font-medium">{fu.subject}</p>
              <span className={`shrink-0 text-[11px] font-medium ${st.cls}`}>{st.label}</span>
            </div>
            <p className="text-[11px] text-muted-foreground">
              {fu.status === "SENT" && fu.sentAt ? `Envoyée le ${fmt(fu.sentAt)}` : `Prévue le ${fmt(fu.scheduledAt)}`} · à {fu.toEmail}
            </p>
            {fu.error && <p className="mt-0.5 text-[11px] text-rose-700">{fu.error}</p>}
            {(fu.status === "SCHEDULED" || fu.status === "FAILED") && (
              <div className="mt-1.5 flex gap-2">
                <button type="button" disabled={busy === fu.id} onClick={() => act(fu.id, "send")} className="inline-flex items-center gap-1 text-[11px] text-gold-600 hover:underline disabled:opacity-50">
                  {busy === fu.id ? <Loader2 className="h-3 w-3 animate-spin" /> : <Send className="h-3 w-3" />} Envoyer maintenant
                </button>
                <button type="button" disabled={busy === fu.id} onClick={() => act(fu.id, "cancel")} className="inline-flex items-center gap-1 text-[11px] text-muted-foreground hover:text-rose-700 disabled:opacity-50">
                  <Trash2 className="h-3 w-3" /> Annuler
                </button>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
