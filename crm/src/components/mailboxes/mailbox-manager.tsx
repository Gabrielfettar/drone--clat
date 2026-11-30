"use client";

import * as React from "react";
import Link from "next/link";
import { toast } from "sonner";
import { Loader2, Plus, Pencil, Trash2, PlugZap, Send, Repeat, Inbox, Star } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { ConnectionBadge, formatDateTime } from "@/components/mailboxes/status";
import { MailboxForm, type MailboxDTO } from "@/components/mailboxes/mailbox-form";
import { WarmupPanel, NetworkPanel } from "@/components/mailboxes/warmup-panel";
import type { MailboxInsight, NetworkInsight } from "@/lib/mailbox-insights";

type CheckResult = { smtp: { ok: boolean; error?: string }; imap: { ok: boolean; error?: string; messages?: number } };
type TestResult = { sent: boolean; error?: string; recipient: string; received?: "INBOX" | "SPAM" | null; imapError?: string; seconds?: number };

export function MailboxManager({ initialAccounts, initialInsights, initialNetwork, userEmail }: {
  initialAccounts: MailboxDTO[];
  initialInsights: Record<string, MailboxInsight>;
  initialNetwork: NetworkInsight;
  userEmail: string;
}) {
  const [accounts, setAccounts] = React.useState(initialAccounts);
  const [insights, setInsights] = React.useState(initialInsights);
  const [network, setNetwork] = React.useState(initialNetwork);
  const [adding, setAdding] = React.useState(initialAccounts.length === 0);

  const refresh = async () => {
    const json = await fetch("/api/outreach/accounts").then((r) => r.json());
    setAccounts(json.accounts ?? []);
    if (json.insights) setInsights(json.insights);
    if (json.network) setNetwork(json.network);
  };

  return (
    <div className="space-y-4">
      <NetworkPanel network={network} />
      {adding ? (
        <MailboxForm
          onCancel={() => setAdding(false)}
          onSaved={async (a) => {
            setAdding(false);
            setAccounts((prev) => [...prev, a]);
            await runCheck(a.id);
            await refresh();
          }}
        />
      ) : (
        <Button onClick={() => setAdding(true)}><Plus className="h-4 w-4" /> Connecter une boîte mail</Button>
      )}

      {accounts.length === 0 && !adding && (
        <Card><CardContent className="py-10 text-center text-sm text-muted-foreground">Aucune boîte mail connectée.</CardContent></Card>
      )}

      {accounts.map((a) => (
        <MailboxCard key={a.id} account={a} insight={insights[a.id]} userEmail={userEmail} onChanged={refresh} />
      ))}
    </div>
  );
}

async function runCheck(id: string): Promise<CheckResult | null> {
  const res = await fetch(`/api/outreach/accounts/${id}/check`, { method: "POST" });
  if (!res.ok) {
    toast.error("Test de connexion impossible");
    return null;
  }
  const result: CheckResult = await res.json();
  if (result.smtp.ok && result.imap.ok) toast.success("Envoi et réception connectés");
  else toast.error([!result.smtp.ok && `Envoi : ${result.smtp.error}`, !result.imap.ok && `Réception : ${result.imap.error}`].filter(Boolean).join(" · "));
  return result;
}

function MailboxCard({ account: a, insight, userEmail, onChanged }: { account: MailboxDTO; insight?: MailboxInsight; userEmail: string; onChanged: () => Promise<void> }) {
  const [editing, setEditing] = React.useState(false);
  const [busy, setBusy] = React.useState<null | "check" | "roundtrip" | "send" | "delete">(null);
  const [testTo, setTestTo] = React.useState(userEmail);
  const [report, setReport] = React.useState<string[] | null>(null);

  const check = async () => {
    setBusy("check");
    const result = await runCheck(a.id);
    if (result) {
      setReport([
        result.smtp.ok ? "✅ Envoi (SMTP) : connexion et authentification OK" : `❌ Envoi (SMTP) : ${result.smtp.error}`,
        result.imap.ok ? `✅ Réception (IMAP) : connecté — ${result.imap.messages ?? 0} message(s) dans la boîte` : `❌ Réception (IMAP) : ${result.imap.error}`,
      ]);
    }
    await onChanged();
    setBusy(null);
  };

  const sendTest = async (to?: string) => {
    setBusy(to ? "send" : "roundtrip");
    setReport([to ? `Envoi d’un email test à ${to}…` : "Envoi d’un email à la boîte elle-même puis attente de sa réception (jusqu’à 30 s)…"]);
    const res = await fetch(`/api/outreach/accounts/${a.id}/send-test`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ to: to ?? "" }),
    });
    const r: TestResult & { error?: string } = await res.json().catch(() => ({ sent: false, error: "Erreur réseau", recipient: "" }));
    const lines: string[] = [];
    if (!r.sent) {
      lines.push(`❌ Envoi échoué : ${r.error}`);
      toast.error("L’email n’a pas pu être envoyé");
    } else if (to) {
      lines.push(`✅ Email envoyé à ${r.recipient}. Vérifie sa réception (et le dossier spam).`);
      toast.success("Email test envoyé");
    } else {
      lines.push(`✅ Envoi OK vers ${r.recipient}`);
      if (r.received === "INBOX") lines.push(`✅ Reçu dans la boîte de réception en ${r.seconds}s — envoi et réception fonctionnent`);
      else if (r.received === "SPAM") lines.push(`⚠️ Reçu, mais classé en SPAM (${r.seconds}s) : vérifie SPF / DKIM / DMARC du domaine`);
      else if (r.imapError) lines.push(`❌ Réception IMAP impossible : ${r.imapError}`);
      else lines.push("⏳ Pas encore reçu après 30 s : réessaie dans quelques minutes ou vérifie le dossier spam");
      if (r.received === "INBOX") toast.success("Test aller-retour réussi"); else toast.warning("Test aller-retour incomplet");
    }
    setReport(lines);
    await onChanged();
    setBusy(null);
  };

  const remove = async () => {
    if (!confirm(`Déconnecter la boîte ${a.config.fromAddress} ? Les emails déjà synchronisés seront supprimés du CRM.`)) return;
    setBusy("delete");
    const res = await fetch(`/api/outreach/accounts/${a.id}`, { method: "DELETE" });
    if (res.ok) toast.success("Boîte mail supprimée"); else toast.error("Suppression impossible");
    await onChanged();
    setBusy(null);
  };

  if (editing) {
    return (
      <MailboxForm
        account={a}
        onCancel={() => setEditing(false)}
        onSaved={async () => {
          setEditing(false);
          await onChanged();
          await check();
        }}
      />
    );
  }

  return (
    <Card className={a.active ? "" : "opacity-60"}>
      <CardContent className="space-y-4 pt-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <p className="truncate font-medium">{a.config.fromAddress}</p>
              {a.kind === "TEAM" ? <Badge variant="emerald">{a.shared ? "Partagée — équipe" : "Suivi — équipe"}</Badge> : a.warmupMode && <Badge variant="sky">Warm-up</Badge>}
              {a.isDefault && <Badge variant="gold" className="gap-1"><Star className="h-3 w-3" /> Par défaut</Badge>}
              {!a.active && <Badge>Désactivée</Badge>}
            </div>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {a.name !== a.config.fromAddress ? `${a.name} · ` : ""}{a.config.fromName || "—"} · {a.config.host || "SMTP non renseigné"}
            </p>
          </div>
          <div className="flex gap-1">
            <Button size="icon" variant="ghost" title="Modifier" onClick={() => setEditing(true)}><Pencil className="h-4 w-4" /></Button>
            <Button size="icon" variant="ghost" title="Supprimer" disabled={busy !== null} onClick={remove}><Trash2 className="h-4 w-4" /></Button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <ConnectionBadge label="Envoi" status={a.smtpStatus} error={a.smtpError} />
          <ConnectionBadge label="Réception" status={a.imapStatus} error={a.imapError} />
          <span className="text-[11px] text-muted-foreground">Dernière synchro : {formatDateTime(a.lastSyncAt)}</span>
        </div>
        {a.kind === "TEAM" ? (
          <div className="space-y-2 rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-3">
            <p className="flex items-center gap-2 text-sm font-medium"><Inbox className="h-4 w-4 text-emerald-600" /> Boîte de suivi — clients & équipe</p>
            <p className="text-xs text-muted-foreground">
              Jamais utilisée pour les campagnes froides ni le warm-up. La réception est synchronisée vers l’onglet « Clients &amp; équipe » de la boîte de réception, et les emails entrent dans le contexte des fiches prospects et des générations IA.
            </p>
            <div className="grid gap-2 sm:grid-cols-3">
              <div className="rounded-lg bg-black/[0.03] px-3 py-2">
                <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Rôle</p>
                <p className="mt-0.5 text-sm font-semibold">Correspondance</p>
              </div>
              <div className="rounded-lg bg-black/[0.03] px-3 py-2">
                <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Prospection</p>
                <p className="mt-0.5 text-sm font-semibold">Exclue</p>
              </div>
              <div className="rounded-lg bg-black/[0.03] px-3 py-2">
                <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Réception</p>
                <p className="mt-0.5 text-sm font-semibold">{a.imapStatus === "OK" ? "Synchro active" : a.imapStatus ?? "—"}</p>
              </div>
            </div>
          </div>
        ) : insight && <WarmupPanel insight={insight} warmupMode={a.warmupMode} dailyQuota={a.dailyQuota} />}
        {(a.smtpStatus === "ERROR" || a.imapStatus === "ERROR") && (
          <div className="rounded-lg border border-rose-500/20 bg-rose-500/5 p-3 text-xs text-rose-700">
            {a.smtpStatus === "ERROR" && <p>Envoi : {a.smtpError}</p>}
            {a.imapStatus === "ERROR" && <p>Réception : {a.imapError}</p>}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="outline" disabled={busy !== null} onClick={check}>
            {busy === "check" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <PlugZap className="h-3.5 w-3.5" />} Tester la connexion
          </Button>
          <Button size="sm" variant="outline" disabled={busy !== null} onClick={() => sendTest()}>
            {busy === "roundtrip" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Repeat className="h-3.5 w-3.5" />} Test envoi + réception
          </Button>
          <div className="flex items-center gap-1">
            <Input className="h-8 w-56 text-xs" type="email" value={testTo} onChange={(e) => setTestTo(e.target.value)} placeholder="destinataire@exemple.fr" />
            <Button size="sm" variant="outline" disabled={busy !== null || !testTo.includes("@")} onClick={() => sendTest(testTo)}>
              {busy === "send" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />} Envoyer un email test
            </Button>
          </div>
          <Button size="sm" variant="ghost" asChild><Link href={`/inbox?account=${a.id}`}><Inbox className="h-3.5 w-3.5" /> Voir les emails reçus</Link></Button>
        </div>

        {report && (
          <div className="space-y-1 rounded-lg border border-black/5 bg-black/[0.02] p-3 text-xs">
            {report.map((line, i) => <p key={i}>{line}</p>)}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
