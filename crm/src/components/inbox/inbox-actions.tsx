"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2, RefreshCw, Reply, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { GuidanceField } from "@/components/ai/guidance-field";

export function SyncInboxButton() {
  const router = useRouter();
  const [loading, setLoading] = React.useState(false);
  const sync = async () => {
    setLoading(true);
    const res = await fetch("/api/inbox/sync", { method: "POST" });
    const json = await res.json().catch(() => ({}));
    setLoading(false);
    if (!res.ok) return toast.error("Synchronisation impossible");
    if (json.errors?.length) toast.error(`Erreur sur ${json.errors.length} boîte(s) : ${json.errors[0].error}`);
    else if (!json.accounts) toast.warning("Aucune boîte avec IMAP configuré");
    else toast.success(json.fetched ? `${json.fetched} nouvel(s) email(s)` : "Aucun nouvel email");
    router.refresh();
  };
  return (
    <Button variant="outline" onClick={sync} disabled={loading}>
      {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />} Synchroniser
    </Button>
  );
}

export function MarkRead({ id }: { id: string }) {
  const router = useRouter();
  React.useEffect(() => {
    fetch(`/api/inbox/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ read: true }) }).then(() => router.refresh());
  }, [id, router]);
  return null;
}

export function ReplyBox({ id, to, initial }: { id: string; to: string; initial?: string }) {
  const router = useRouter();
  const [body, setBody] = React.useState(initial ?? "");
  const [sending, setSending] = React.useState(false);
  const send = async () => {
    setSending(true);
    const res = await fetch(`/api/inbox/${id}/reply`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ body }) });
    const json = await res.json().catch(() => ({}));
    setSending(false);
    if (!res.ok) return toast.error(json.error ?? "Envoi impossible");
    toast.success(`Réponse envoyée à ${to}`);
    setBody("");
    router.refresh();
  };
  return (
    <div className="space-y-2">
      <Textarea rows={5} value={body} onChange={(e) => setBody(e.target.value)} placeholder={`Répondre à ${to}…`} />
      <div className="flex justify-end">
        <Button size="sm" onClick={send} disabled={sending || !body.trim()}>
          {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Reply className="h-4 w-4" />} Envoyer la réponse
        </Button>
      </div>
    </div>
  );
}

const ACTION_LABELS: Record<string, string> = { REPLY: "Réponse", RDV: "Proposition de RDV", PROPOSAL: "Proposition commerciale", INFO: "À archiver" };

/** AI draft for a single email (optional guidance first) — fills the reply box with the prepared answer. */
export function AiDraftButton({ id }: { id: string }) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [guidance, setGuidance] = React.useState("");
  const [loading, setLoading] = React.useState(false);
  const run = async () => {
    setLoading(true);
    const res = await fetch(`/api/inbox/${id}/draft`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ guidance: guidance.trim() || undefined }) });
    const json = await res.json().catch(() => ({}));
    setLoading(false);
    if (!res.ok) return toast.error(json.error ?? "Analyse impossible");
    toast.success(`Brouillon prêt — ${ACTION_LABELS[json.action] ?? json.action}`, { description: json.summary });
    setOpen(false);
    router.refresh();
  };
  return (
    <Dialog open={open} onOpenChange={(v) => !loading && setOpen(v)}>
      <DialogTrigger asChild>
        <Button size="sm" variant="outline"><Sparkles className="h-4 w-4" /> Réponse IA</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Réponse IA</DialogTitle>
          <DialogDescription>Claude lit le fil et la fiche CRM de l’expéditeur. Ajoute un contexte si besoin, ou lance directement.</DialogDescription>
        </DialogHeader>
        <GuidanceField value={guidance} onChange={setGuidance} placeholder="Ex. : accepter le RDV de mardi, refuser poliment, demander son SIRET, ton plus direct…" />
        <Button onClick={run} disabled={loading}>{loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />} Rédiger</Button>
      </DialogContent>
    </Dialog>
  );
}

/** Manual inbound-lead scan: mailbox + website sheet → qualified leads with deals. */
export function IngestLeadsButton() {
  const router = useRouter();
  const [loading, setLoading] = React.useState(false);
  const run = async () => {
    setLoading(true);
    const res = await fetch("/api/inbox/ingest", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ full: true }) });
    const json = await res.json().catch(() => ({}));
    setLoading(false);
    if (!res.ok) return toast.error(json.error ?? "Analyse impossible");
    const mail = json.emails ?? {};
    const site = json.website ?? {};
    const parts = [
      json.fetched ? `${json.fetched} email(s) synchronisé(s)` : null,
      mail.created || mail.rescanCreated ? `${(mail.created ?? 0) + (mail.rescanCreated ?? 0)} lead(s) créé(s) depuis les emails` : null,
      site.created ? `${site.created} lead(s) créé(s) depuis le site` : null,
      mail.removed ? `${mail.removed} faux lead(s) nettoyé(s)` : null,
      json.deals?.revalued ? `${json.deals.revalued} deal(s) à 0 € valorisé(s)` : null,
      json.deals?.renamed ? `${json.deals.renamed} fiche(s) renommée(s) depuis la signature` : null,
      mail.pending ? `${mail.pending} expéditeur(s) en attente d'analyse` : null,
      ...(mail.reasons ?? []).slice(0, 6),
      site.error ?? mail.error ?? json.emailsError ?? json.websiteError ?? null,
    ].filter(Boolean);
    if (mail.created || mail.rescanCreated || site.created || mail.removed || json.deals?.revalued) toast.success("Analyse terminée", { description: parts.join(" · ") });
    else toast.info("Rien de nouveau", { description: parts.join(" · ") || "Aucun lead entrant détecté" });
    router.refresh();
  };
  return (
    <Button variant="outline" size="sm" onClick={run} disabled={loading}>
      {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />} Détecter les leads entrants
    </Button>
  );
}

/** Turns one email into a qualified prospect on demand. */
export function ConvertLeadButton({ id }: { id: string }) {
  const router = useRouter();
  const [loading, setLoading] = React.useState(false);
  const run = async () => {
    setLoading(true);
    const res = await fetch(`/api/inbox/${id}/convert`, { method: "POST" });
    const json = await res.json().catch(() => ({}));
    setLoading(false);
    if (!res.ok) return toast.error(json.error ?? "Conversion impossible");
    toast.success(json.created ? "Prospect créé — pipeline, entreprise et tâche générés" : "Email rattaché au prospect existant");
    router.push(`/leads/${json.leadId}`);
  };
  return (
    <Button size="sm" onClick={run} disabled={loading}>
      {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />} Convertir en prospect
    </Button>
  );
}

/** Bulk agent: drafts replies for every recent inbound email on the team mailboxes. */
export function AnalyzeInboxButton({ days: initialDays }: { days: number }) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [days, setDays] = React.useState(initialDays);
  const [guidance, setGuidance] = React.useState("");
  const [loading, setLoading] = React.useState(false);
  const run = async () => {
    setLoading(true);
    const res = await fetch("/api/inbox/analyze", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ days, guidance: guidance.trim() || undefined }) });
    const json = await res.json().catch(() => ({}));
    setLoading(false);
    if (!res.ok) return toast.error(json.error ?? "Analyse impossible");
    toast.success(`${json.drafted} brouillon(s) préparé(s)`, { description: json.total ? `${json.total} email(s) analysé(s) sur ${days} jours` : "Aucun email à traiter" });
    setOpen(false);
    router.refresh();
  };
  return (
    <Dialog open={open} onOpenChange={(v) => !loading && setOpen(v)}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm"><Sparkles className="h-4 w-4" /> Agent mail</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Agent mail — brouillons en masse</DialogTitle>
          <DialogDescription>Prépare un brouillon de réponse pour chaque email reçu sur les boîtes équipe (12 max par passage). Rien n’est envoyé.</DialogDescription>
        </DialogHeader>
        <label className="flex items-center gap-2 text-sm">
          Remonter sur
          <select className="h-9 rounded-md border border-input bg-background px-2 text-sm" value={days} onChange={(e) => setDays(Number(e.target.value))}>
            {[3, 7, 14, 30].map((d) => <option key={d} value={d}>{d} jours</option>)}
          </select>
        </label>
        <GuidanceField value={guidance} onChange={setGuidance} placeholder="Consignes pour tous les brouillons : ex. on est fermés jusqu’au 4, proposer des RDV la semaine prochaine…" />
        <Button onClick={run} disabled={loading}>{loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />} Préparer les brouillons</Button>
      </DialogContent>
    </Dialog>
  );
}
