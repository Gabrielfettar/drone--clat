"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ArrowDownLeft, ArrowUpRight, FileText, Loader2, Mail, Paperclip, Reply, Send, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

export type LeadMail = {
  id: string;
  direction: "IN" | "OUT";
  originLabel: string;
  from: string;
  to: string | null;
  subject: string;
  text: string;
  receivedAt: string;
  automated: boolean;
  mailbox: string;
  attachments: { id: string; filename: string }[];
};

export type LeadMailStats = {
  received: number;
  sent: number;
  avgResponse: string;
  awaitingReply: boolean;
  waiting: string | null;
  lastExchange: string | null;
};

type Draft = {
  to: string;
  subject: string;
  body: string;
  replyToId: string | null;
  accountId: string | null;
  accounts: { id: string; label: string }[];
  ai: boolean;
  note?: string;
};
type Kind = "reply" | "proposal" | "new";

const fmt = (d: string) => new Date(d).toLocaleString("fr-FR", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Paris" });

function Stat({ label, value, tone }: { label: string; value: string; tone?: "warn" | "ok" }) {
  return (
    <div className="rounded-lg border border-black/5 bg-black/[0.02] px-3 py-2">
      <p className="text-[10px] uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className={`text-sm font-semibold ${tone === "warn" ? "text-amber-700" : tone === "ok" ? "text-emerald-700" : ""}`}>{value}</p>
    </div>
  );
}

function MailItem({ mail, onReply, canSend }: { mail: LeadMail; onReply: (id: string) => void; canSend: boolean }) {
  const [open, setOpen] = React.useState(false);
  const long = mail.text.length > 420;
  const inbound = mail.direction === "IN";
  return (
    <li className={`rounded-xl border p-3 ${inbound ? "border-sky-500/15 bg-sky-500/[0.03]" : "border-black/5 bg-black/[0.015]"}`}>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-muted-foreground">
        {inbound ? <ArrowDownLeft className="h-3.5 w-3.5 text-sky-700" /> : <ArrowUpRight className="h-3.5 w-3.5 text-emerald-700" />}
        <span className="font-medium text-foreground/80">{mail.originLabel}</span>
        <span>·</span>
        <span className="truncate">{inbound ? `de ${mail.from}` : `à ${mail.to ?? "?"}`}</span>
        <span>·</span>
        <span>{fmt(mail.receivedAt)}</span>
        {mail.automated && <span className="rounded bg-black/5 px-1.5">automatique</span>}
        <span className="ml-auto hidden sm:inline">{mail.mailbox}</span>
      </div>
      <p className="mt-1.5 text-sm font-medium">{mail.subject}</p>
      {mail.text && (
        <p className="mt-1 whitespace-pre-wrap text-sm text-foreground/85">
          {open || !long ? mail.text : `${mail.text.slice(0, 420)}…`}
        </p>
      )}
      {mail.attachments.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {mail.attachments.map((a) => (
            <a key={a.id} href={`/api/attachments/${a.id}`} className="inline-flex items-center gap-1 rounded-md border border-black/10 px-2 py-0.5 text-[11px] hover:bg-black/5">
              <Paperclip className="h-3 w-3" /> {a.filename}
            </a>
          ))}
        </div>
      )}
      <div className="mt-2 flex gap-2">
        {long && (
          <button type="button" className="text-[11px] text-gold-600 hover:underline" onClick={() => setOpen((v) => !v)}>
            {open ? "Réduire" : "Lire tout"}
          </button>
        )}
        {inbound && canSend && (
          <button type="button" className="inline-flex items-center gap-1 text-[11px] text-sky-700 hover:underline" onClick={() => onReply(mail.id)}>
            <Reply className="h-3 w-3" /> Répondre
          </button>
        )}
      </div>
    </li>
  );
}

/** Onglet « E-mails » de la fiche : tout l'historique, réponse, proposition commerciale, nouveau mail. */
export function LeadEmails({
  leadId, leadEmail, mails, stats, canSend, aiEnabled,
}: { leadId: string; leadEmail: string | null; mails: LeadMail[]; stats: LeadMailStats; canSend: boolean; aiEnabled: boolean }) {
  const router = useRouter();
  const [kind, setKind] = React.useState<Kind | null>(null);
  const [draft, setDraft] = React.useState<Draft | null>(null);
  const [loading, setLoading] = React.useState<string | null>(null);
  const [guidance, setGuidance] = React.useState("");

  const requestDraft = async (k: "reply" | "proposal", opts: { messageId?: string; useAi?: boolean } = {}) => {
    setLoading(opts.useAi ? "ai" : k);
    const res = await fetch(`/api/leads/${leadId}/emails`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "draft", kind: k, messageId: opts.messageId ?? null, useAi: opts.useAi, guidance: guidance.trim() || undefined }),
    });
    const json = await res.json().catch(() => ({}));
    setLoading(null);
    if (!res.ok) { toast.error(json.error ?? "Brouillon impossible"); return; }
    setKind(k);
    setDraft(json);
  };

  const newMail = async () => {
    // Le brouillon « réponse » sans mail reçu renvoie un mail vierge avec les boîtes disponibles
    setLoading("new");
    const res = await fetch(`/api/leads/${leadId}/emails`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "draft", kind: "reply", messageId: "none" }) });
    const json = await res.json().catch(() => ({}));
    setLoading(null);
    if (!res.ok) { toast.error(json.error ?? "Impossible d'ouvrir l'éditeur"); return; }
    setKind("new");
    setDraft({ ...json, subject: "", replyToId: null, body: json.body?.startsWith("Bonjour") && !json.replyToId ? json.body : "" });
  };

  const send = async () => {
    if (!draft || !kind) return;
    if (!draft.accountId) return toast.error("Aucune boîte mail connectée au CRM (menu Boîtes mail).");
    setLoading("send");
    const res = await fetch(`/api/leads/${leadId}/emails`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "send", kind, to: draft.to, subject: draft.subject, body: draft.body, replyToId: draft.replyToId, accountId: draft.accountId }),
    });
    const json = await res.json().catch(() => ({}));
    setLoading(null);
    if (!res.ok) { toast.error(json.error ?? "Envoi impossible"); return; }
    toast.success(`E-mail envoyé depuis ${json.from}`);
    setDraft(null);
    setKind(null);
    setGuidance("");
    router.refresh();
  };

  const disabled = !leadEmail || !canSend;
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Stat label="Reçus" value={String(stats.received)} />
        <Stat label="Envoyés" value={String(stats.sent)} />
        <Stat label="Délai moyen de réponse" value={stats.avgResponse} />
        <Stat
          label="Statut"
          value={stats.awaitingReply ? `Attend une réponse (${stats.waiting})` : stats.lastExchange ? "À jour" : "Aucun échange"}
          tone={stats.awaitingReply ? "warn" : stats.lastExchange ? "ok" : undefined}
        />
      </div>

      <div className="flex flex-wrap gap-2">
        <Button size="sm" disabled={disabled || loading !== null} onClick={() => requestDraft("reply")}>
          {loading === "reply" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Reply className="h-3.5 w-3.5" />} Répondre à la demande
        </Button>
        <Button size="sm" variant="outline" disabled={disabled || loading !== null} onClick={() => requestDraft("proposal")}>
          {loading === "proposal" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileText className="h-3.5 w-3.5" />} Proposition commerciale
        </Button>
        <Button size="sm" variant="ghost" disabled={disabled || loading !== null} onClick={newMail}>
          {loading === "new" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Mail className="h-3.5 w-3.5" />} Nouveau mail
        </Button>
        {!leadEmail && <p className="self-center text-xs text-muted-foreground">Ajoutez l'e-mail du prospect dans « Coordonnées » pour lui écrire.</p>}
      </div>

      {mails.length === 0 ? (
        <p className="rounded-xl border border-dashed border-black/10 p-6 text-center text-sm text-muted-foreground">
          Aucun e-mail avec ce prospect pour l'instant. Les mails reçus et envoyés (CRM, webmail, téléphone) s'afficheront ici automatiquement.
        </p>
      ) : (
        <ol className="space-y-2">
          {[...mails].reverse().map((m) => (
            <MailItem key={m.id} mail={m} canSend={canSend && Boolean(leadEmail)} onReply={(id) => requestDraft("reply", { messageId: id })} />
          ))}
        </ol>
      )}

      <Dialog open={Boolean(draft)} onOpenChange={(o) => { if (!o) { setDraft(null); setKind(null); } }}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>{kind === "proposal" ? "Proposition commerciale" : kind === "reply" && draft?.replyToId ? "Répondre" : "Nouveau mail"}</DialogTitle>
            <DialogDescription>Relisez et modifiez avant d'envoyer : rien ne part sans votre clic. La signature de la boîte est ajoutée automatiquement.</DialogDescription>
          </DialogHeader>
          {draft && (
            <div className="space-y-3">
              {draft.note && <p className="rounded-lg bg-amber-500/10 px-3 py-2 text-xs text-amber-800">{draft.note}</p>}
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label className="text-xs">Depuis</Label>
                  <select
                    className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm"
                    value={draft.accountId ?? ""}
                    onChange={(e) => setDraft({ ...draft, accountId: e.target.value || null })}
                  >
                    {draft.accounts.length === 0 && <option value="">Aucune boîte connectée</option>}
                    {draft.accounts.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}
                  </select>
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">À</Label>
                  <Input value={draft.to} onChange={(e) => setDraft({ ...draft, to: e.target.value })} />
                </div>
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Objet</Label>
                <Input value={draft.subject} onChange={(e) => setDraft({ ...draft, subject: e.target.value })} />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Message</Label>
                <Textarea rows={14} value={draft.body} onChange={(e) => setDraft({ ...draft, body: e.target.value })} />
              </div>
              {aiEnabled && kind !== "new" && (
                <div className="flex flex-col gap-2 sm:flex-row">
                  <Input placeholder="Consigne pour l'IA (facultatif) : « plus court », « insister sur la date »…" value={guidance} onChange={(e) => setGuidance(e.target.value)} />
                  <Button type="button" variant="outline" size="sm" disabled={loading !== null} onClick={() => requestDraft(kind === "proposal" ? "proposal" : "reply", { messageId: draft.replyToId ?? undefined, useAi: true })}>
                    {loading === "ai" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />} {kind === "proposal" ? "Personnaliser avec l'IA" : "Réécrire avec l'IA"}
                  </Button>
                </div>
              )}
              <div className="flex justify-end">
                <Button onClick={send} disabled={loading !== null || !draft.subject.trim() || !draft.body.trim()}>
                  {loading === "send" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />} Envoyer
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
