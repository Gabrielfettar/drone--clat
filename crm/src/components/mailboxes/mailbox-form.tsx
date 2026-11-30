"use client";

import * as React from "react";
import { toast } from "sonner";
import { Loader2, Save, ChevronDown, ChevronUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DEFAULT_MAIL_PROVIDER, MAIL_PROVIDERS, detectProvider, type MailProviderId } from "@/lib/mail-providers";
import { RECOMMENDED_COLD_PER_MAILBOX } from "@/lib/warmup-plan";

export type MailboxDTO = {
  id: string;
  kind: "OUTREACH" | "TEAM";
  shared?: boolean;
  name: string;
  warmupMode: boolean;
  dailyQuota: number;
  sentToday: number;
  sentResetAt: Date | string | null;
  isDefault: boolean;
  active: boolean;
  createdAt: Date | string;
  smtpStatus: string | null;
  smtpError: string | null;
  smtpCheckedAt: Date | string | null;
  imapStatus: string | null;
  imapError: string | null;
  imapCheckedAt: Date | string | null;
  lastSyncAt: Date | string | null;
  config: {
    provider?: string; host?: string; port?: number; secure?: boolean; user?: string; fromName?: string; fromAddress?: string;
    imapHost?: string; imapPort?: number; imapSecure?: boolean; imapUser?: string; signature?: string; hasPass?: boolean; hasImapPass?: boolean;
  };
};

type Draft = {
  name: string; provider: MailProviderId; fromName: string; fromAddress: string; user: string; pass: string;
  host: string; port: number; secure: boolean; imapHost: string; imapPort: number; imapSecure: boolean; imapUser: string; imapPass: string;
  signature: string; dailyQuota: number; warmupMode: boolean; isDefault: boolean; active: boolean;
  kind: "OUTREACH" | "TEAM"; shared: boolean;
};

function draftFrom(a?: MailboxDTO): Draft {
  const c = a?.config ?? {};
  const provider = a ? detectProvider(c.provider, c.host) : DEFAULT_MAIL_PROVIDER;
  const preset = MAIL_PROVIDERS[provider];
  return {
    name: a?.name ?? "",
    provider,
    fromName: c.fromName ?? "",
    fromAddress: c.fromAddress ?? "",
    user: c.user && c.user !== c.fromAddress ? c.user : "",
    pass: "",
    host: c.host ?? preset.host,
    port: c.port ?? preset.port,
    secure: c.secure ?? preset.secure,
    imapHost: c.imapHost ?? preset.imapHost,
    imapPort: c.imapPort ?? preset.imapPort,
    imapSecure: c.imapSecure ?? true,
    imapUser: c.imapUser && c.imapUser !== (c.user || c.fromAddress) ? c.imapUser : "",
    imapPass: "",
    signature: c.signature ?? "",
    dailyQuota: a?.dailyQuota ?? 40,
    warmupMode: a?.warmupMode ?? true,
    isDefault: a?.isDefault ?? false,
    active: a?.active ?? true,
    kind: a?.kind ?? "OUTREACH",
    shared: a?.shared ?? false,
  };
}

export function MailboxForm({ account, onSaved, onCancel }: { account?: MailboxDTO; onSaved: (a: MailboxDTO) => void; onCancel: () => void }) {
  const [d, setD] = React.useState<Draft>(() => draftFrom(account));
  const [advanced, setAdvanced] = React.useState(Boolean(account && d.provider === "custom"));
  const [saving, setSaving] = React.useState(false);
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD((p) => ({ ...p, [k]: v }));
  const preset = MAIL_PROVIDERS[d.provider];

  const chooseProvider = (provider: MailProviderId) => {
    const p = MAIL_PROVIDERS[provider];
    setD((prev) => ({ ...prev, provider, ...(provider === "custom" ? {} : { host: p.host, port: p.port, secure: p.secure, imapHost: p.imapHost, imapPort: p.imapPort, imapSecure: true }) }));
    if (provider === "custom") setAdvanced(true);
  };

  const save = async () => {
    if (!d.fromAddress.includes("@")) return toast.error("Adresse email invalide");
    if (!account && !d.pass) return toast.error("Mot de passe requis");
    setSaving(true);
    const payload = {
      name: d.name.trim() || d.fromAddress,
      kind: d.kind,
      shared: d.kind === "TEAM" ? d.shared : false,
      dailyQuota: d.dailyQuota,
      warmupMode: d.kind === "OUTREACH" ? d.warmupMode : false,
      isDefault: d.kind === "OUTREACH" ? d.isDefault : false,
      active: d.active,
      config: {
        provider: d.provider, host: d.host, port: d.port, secure: d.secure,
        user: d.user.trim() || d.fromAddress.trim(), pass: d.pass,
        fromName: d.fromName, fromAddress: d.fromAddress.trim(),
        imapHost: d.imapHost, imapPort: d.imapPort, imapSecure: d.imapSecure,
        imapUser: d.imapUser.trim(), imapPass: d.imapPass, signature: d.signature,
      },
    };
    const res = await fetch(account ? `/api/outreach/accounts/${account.id}` : "/api/outreach/accounts", {
      method: account ? "PATCH" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const json = await res.json().catch(() => ({}));
    setSaving(false);
    if (!res.ok) return toast.error(json.error ?? "Enregistrement impossible");
    toast.success("Boîte mail enregistrée — test de connexion en cours…");
    onSaved(json.account);
  };

  return (
    <div className="space-y-4 rounded-xl border border-black/10 bg-black/[0.02] p-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Fournisseur">
          <Select value={d.provider} onValueChange={(v) => chooseProvider(v as MailProviderId)}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              {Object.entries(MAIL_PROVIDERS).map(([id, p]) => <SelectItem key={id} value={id}>{p.label}</SelectItem>)}
            </SelectContent>
          </Select>
        </Field>
        <Field label="Usage de la boîte">
          <Select value={d.kind} onValueChange={(v) => set("kind", v as "OUTREACH" | "TEAM")}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="OUTREACH">Prospection (campagnes froides)</SelectItem>
              <SelectItem value="TEAM">Équipe — suivi clients & admin</SelectItem>
            </SelectContent>
          </Select>
        </Field>
        <Field label="Nom interne (optionnel)">
          <Input value={d.name} onChange={(e) => set("name", e.target.value)} placeholder="Ex : Contact — domaine drone-eclat.fr" />
        </Field>
        <Field label="Adresse email d’envoi *">
          <Input type="email" value={d.fromAddress} onChange={(e) => set("fromAddress", e.target.value)} placeholder="contact@drone-eclat.fr" />
        </Field>
        <Field label="Nom affiché au destinataire">
          <Input value={d.fromName} onChange={(e) => set("fromName", e.target.value)} placeholder="Drone Éclat" />
        </Field>
        <Field label={account?.config.hasPass ? "Mot de passe (laisser vide pour conserver)" : "Mot de passe / mot de passe d’application *"}>
          <Input type="password" autoComplete="new-password" value={d.pass} onChange={(e) => set("pass", e.target.value)} placeholder={account?.config.hasPass ? "•••••••• enregistré" : ""} />
        </Field>
        <Field label="Identifiant (si différent de l’adresse)">
          <Input value={d.user} onChange={(e) => set("user", e.target.value)} placeholder={d.fromAddress || "= adresse email"} />
        </Field>
      </div>
      <p className="text-xs text-muted-foreground">{preset.help}</p>

      <button type="button" onClick={() => setAdvanced((v) => !v)} className="flex items-center gap-1 text-xs text-gold-600 hover:text-gold-700">
        {advanced ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />} Paramètres serveurs SMTP / IMAP
      </button>
      {advanced && (
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2 rounded-lg border border-black/5 p-3">
            <p className="text-[11px] uppercase tracking-wider text-muted-foreground">Envoi — SMTP</p>
            <Input placeholder="smtp.exemple.fr" value={d.host} onChange={(e) => set("host", e.target.value)} />
            <div className="flex items-center gap-3">
              <Input type="number" className="w-28" value={d.port} onChange={(e) => { const port = Number(e.target.value); setD((p) => ({ ...p, port, secure: port === 465 ? true : port === 587 ? false : p.secure })); }} />
              <label className="flex items-center gap-2 text-xs"><Switch checked={d.secure} onCheckedChange={(v) => set("secure", v)} /> SSL/TLS direct</label>
            </div>
            {![465, 587, 25, 2525].includes(d.port) && <p className="text-xs text-amber-700">Port inhabituel : en général 465 (SSL activé) ou 587 (SSL désactivé).</p>}
            {(d.port === 465 && !d.secure) || (d.port === 587 && d.secure) ? <p className="text-xs text-amber-700">{d.port === 465 ? "Le port 465 nécessite « SSL/TLS direct » activé." : "Le port 587 fonctionne avec « SSL/TLS direct » désactivé."}</p> : null}
          </div>
          <div className="space-y-2 rounded-lg border border-black/5 p-3">
            <p className="text-[11px] uppercase tracking-wider text-muted-foreground">Réception — IMAP</p>
            <Input placeholder="imap.exemple.fr" value={d.imapHost} onChange={(e) => set("imapHost", e.target.value)} />
            <div className="flex items-center gap-3">
              <Input type="number" className="w-28" value={d.imapPort} onChange={(e) => set("imapPort", Number(e.target.value))} />
              <label className="flex items-center gap-2 text-xs"><Switch checked={d.imapSecure} onCheckedChange={(v) => set("imapSecure", v)} /> SSL</label>
            </div>
            {![993, 143].includes(d.imapPort) && <p className="text-xs text-amber-700">Port inhabituel : en général 993 (SSL activé).</p>}
            <Input placeholder="Identifiant IMAP (si différent)" value={d.imapUser} onChange={(e) => set("imapUser", e.target.value)} />
            <Input type="password" autoComplete="new-password" placeholder={account?.config.hasImapPass ? "Mot de passe IMAP enregistré" : "Mot de passe IMAP (si différent)"} value={d.imapPass} onChange={(e) => set("imapPass", e.target.value)} />
          </div>
        </div>
      )}

      <Field label={d.kind === "TEAM" ? "Signature ajoutée aux emails envoyés" : "Signature ajoutée aux emails de campagne"}>
        <Textarea rows={3} value={d.signature} onChange={(e) => set("signature", e.target.value)} placeholder={"L’équipe Drone Éclat\nNettoyage de toitures et façades par drone\nCompiègne (Oise)"} />
      </Field>

      <div className="grid gap-3 sm:grid-cols-[180px_1fr] sm:items-end">
        {d.kind === "OUTREACH" && (
          <Field label="Objectif prospection / jour">
            <Input type="number" min={1} max={2000} value={d.dailyQuota} onChange={(e) => set("dailyQuota", Number(e.target.value))} />
          </Field>
        )}
        <div className="flex flex-wrap gap-4 pb-2 text-xs">
          {d.kind === "OUTREACH" && <label className="flex items-center gap-2"><Switch checked={d.warmupMode} onCheckedChange={(v) => set("warmupMode", v)} /> Warm-up automatique</label>}
          {d.kind === "OUTREACH" && <label className="flex items-center gap-2"><Switch checked={d.isDefault} onCheckedChange={(v) => set("isDefault", v)} /> Boîte par défaut</label>}
          {d.kind === "TEAM" && <label className="flex items-center gap-2"><Switch checked={d.shared} onCheckedChange={(v) => set("shared", v)} /> Partagée avec toute l’équipe</label>}
          <label className="flex items-center gap-2"><Switch checked={d.active} onCheckedChange={(v) => set("active", v)} /> Active</label>
        </div>
      </div>

      {d.kind === "TEAM" && <p className="text-xs text-emerald-700">Boîte de suivi : jamais de prospection ni de warm-up — les emails reçus alimentent l’onglet « Clients &amp; équipe » et le contexte CRM.</p>}
      {d.kind === "TEAM" && d.shared && <p className="text-xs text-muted-foreground">Partagée : tous les utilisateurs de la messagerie (ex. ton associé) lisent les e-mails de cette boîte dans « Boîte de réception » et peuvent y répondre depuis cette adresse. Réservé aux administrateurs.</p>}
      {d.kind === "OUTREACH" && d.dailyQuota > RECOMMENDED_COLD_PER_MAILBOX && <p className="text-xs text-amber-700">Au-delà de {RECOMMENDED_COLD_PER_MAILBOX} emails de prospection par jour et par boîte, le risque de spam augmente : ajoute plutôt des boîtes.</p>}
      {d.kind === "OUTREACH" && !d.warmupMode && <p className="text-xs text-amber-700">Sans warm-up, la boîte envoie tout de suite son objectif complet et ne participe pas au réseau de warm-up. Déconseillé pour une boîte ou un domaine récent.</p>}
      {d.kind === "OUTREACH" && account?.warmupMode && !d.warmupMode && <p className="text-xs text-muted-foreground">Réactiver le warm-up plus tard recommencera la montée progressive depuis le jour 1.</p>}

      <div className="flex justify-end gap-2">
        <Button variant="ghost" onClick={onCancel}>Annuler</Button>
        <Button onClick={save} disabled={saving}>{saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} Enregistrer et tester</Button>
      </div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="space-y-1.5"><Label className="text-xs">{label}</Label>{children}</div>;
}
