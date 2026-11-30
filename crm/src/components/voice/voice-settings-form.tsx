"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { AlertTriangle, CheckCircle2, Loader2, Save, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { selectClass } from "@/components/leads/edit-property-dialog";
import type { VoiceSettingsView } from "@/lib/voice";

const KIND = { achete: "acheté chez Twilio", verifie: "numéro vérifié" } as const;

function Status({ ok, children }: { ok: boolean; children: React.ReactNode }) {
  const Icon = ok ? CheckCircle2 : AlertTriangle;
  return <p className={`flex items-start gap-1.5 text-sm ${ok ? "text-emerald-700" : "text-amber-700"}`}><Icon className="mt-0.5 h-4 w-4 shrink-0" /> <span>{children}</span></p>;
}

async function send(url: string, method: string, body?: unknown) {
  const res = await fetch(url, { method, headers: body ? { "Content-Type": "application/json" } : undefined, body: body ? JSON.stringify(body) : undefined });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) { toast.error(json.error ?? "Enregistrement impossible", json.issues ? { description: json.issues.join(" · ") } : undefined); return null; }
  return json as VoiceSettingsView;
}

/** Réglages → Téléphonie : compte Twilio de l'entreprise et numéro affiché de la personne connectée. */
export function VoiceSettingsForm({ initial }: { initial: VoiceSettingsView }) {
  const router = useRouter();
  const [view, setView] = React.useState(initial);
  const [sid, setSid] = React.useState(initial.accountSid ?? "");
  const [token, setToken] = React.useState("");
  const [callerId, setCallerId] = React.useState(initial.callerId ?? "");
  const [mine, setMine] = React.useState(initial.myCallerId ?? "");
  const [busy, setBusy] = React.useState<"save" | "delete" | "mine" | null>(null);

  const apply = (v: VoiceSettingsView) => { setView(v); setSid(v.accountSid ?? ""); setToken(""); setCallerId(v.callerId ?? ""); setMine(v.myCallerId ?? ""); router.refresh(); };
  const sameAccount = Boolean(view.accountSid) && sid.trim() === view.accountSid;
  const numbers = sameAccount ? view.numbers : [];

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy("save");
    const v = await send("/api/voice/settings", "PUT", { accountSid: sid.trim(), authToken: token.trim() || null, callerId: sameAccount ? callerId || null : null });
    setBusy(null);
    if (!v) return;
    apply(v);
    toast.success("Compte Twilio vérifié et enregistré", v.callerId ? { description: `Numéro affiché : ${v.callerId}` } : { description: "Aucun numéro sur ce compte : achète ou vérifie un numéro dans Twilio." });
  };
  const remove = async () => {
    if (!window.confirm("Retirer le compte Twilio du CRM ? Le bouton « Appeler » ouvrira de nouveau le téléphone de l'appareil.")) return;
    setBusy("delete");
    const v = await send("/api/voice/settings", "DELETE");
    setBusy(null);
    if (v) { apply(v); toast.success("Compte Twilio retiré"); }
  };
  const saveMine = async (value: string) => {
    setMine(value); setBusy("mine");
    const v = await send("/api/voice/settings/me", "PUT", { callerId: value || null });
    setBusy(null);
    if (v) { apply(v); toast.success(value ? `Tes appels afficheront ${value}` : "Tes appels afficheront le numéro de l'entreprise"); } else setMine(view.myCallerId ?? "");
  };

  const ready = view.configured && !view.error && Boolean(view.myCallerId ?? view.callerId);
  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">État</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          {!view.configured && <Status ok={false}>Aucun compte Twilio : le bouton « Appeler » ouvre le téléphone de l’appareil.</Status>}
          {view.configured && !view.error && <Status ok>Compte Twilio connecté{view.account?.name ? ` : ${view.account.name}` : ""}{view.source === "env" ? " (réglé par les variables Railway)" : ""}.</Status>}
          {view.error && <Status ok={false}>{view.error}</Status>}
          {view.configured && !view.error && <Status ok={Boolean(view.callerId)}>{view.callerId ? `Numéro affiché aux prospects : ${view.callerId}` : "Aucun numéro affiché : choisis-en un ci-dessous."}</Status>}
          {view.account?.type === "Trial" && <Status ok={false}>Compte Twilio d’essai : il ne peut appeler que les numéros vérifiés dans Twilio. Passe-le en compte payant pour appeler les prospects.</Status>}
          {ready && <p className="text-xs text-muted-foreground">Le téléphone intégré est actif pour toute l’équipe commerciale.</p>}
          {view.updatedAt && <p className="text-xs text-muted-foreground">Dernière modification le {new Date(view.updatedAt).toLocaleString("fr-FR", { dateStyle: "long", timeStyle: "short" })}{view.updatedBy ? ` par ${view.updatedBy}` : ""}.</p>}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Compte Twilio de l’entreprise</CardTitle>
          <CardDescription>Les deux identifiants sont sur la page d’accueil de la console Twilio (console.twilio.com), rubrique « Account Info ». Le jeton est gardé chiffré et n’est plus jamais affiché.</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={save} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="tw-sid">Identifiant du compte (Account SID)</Label>
              <Input id="tw-sid" value={sid} onChange={(e) => setSid(e.target.value)} placeholder="ACxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx" autoComplete="off" spellCheck={false} required />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="tw-token">Jeton (Auth Token)</Label>
              <Input id="tw-token" type="password" value={token} onChange={(e) => setToken(e.target.value)} placeholder={sameAccount ? "Déjà enregistré. Laisse vide pour le garder." : "32 caractères"} autoComplete="new-password" spellCheck={false} required={!sameAccount} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="tw-caller">Numéro affiché aux prospects</Label>
              {numbers.length > 0 ? (
                <select id="tw-caller" className={selectClass} value={callerId} onChange={(e) => setCallerId(e.target.value)}>
                  {!callerId && <option value="">Choisir un numéro</option>}
                  {numbers.map((n) => <option key={n.number} value={n.number}>{n.number}{n.label && n.label !== n.number ? ` · ${n.label}` : ""} ({KIND[n.kind]})</option>)}
                </select>
              ) : (
                <p className="text-sm text-muted-foreground">{sameAccount && !view.error ? "Aucun numéro sur ce compte : achète un numéro ou vérifie le tien dans Twilio (Phone Numbers), puis reviens ici." : "Les numéros du compte apparaîtront ici après l’enregistrement."}</p>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              <Button type="submit" disabled={busy !== null}>{busy === "save" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} Vérifier et enregistrer</Button>
              {view.source === "crm" && <Button type="button" variant="outline" onClick={remove} disabled={busy !== null}>{busy === "delete" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />} Retirer le compte</Button>}
            </div>
          </form>
        </CardContent>
      </Card>

      {view.configured && view.numbers.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Mon numéro affiché</CardTitle>
            <CardDescription>Le numéro que voient les prospects quand c’est toi qui appelles. Pour afficher ton portable, vérifie-le d’abord dans Twilio (Phone Numbers → Verified Caller IDs).</CardDescription>
          </CardHeader>
          <CardContent>
            <select aria-label="Mon numéro affiché" className={selectClass} value={mine} disabled={busy !== null} onChange={(e) => saveMine(e.target.value)}>
              <option value="">Numéro de l’entreprise{view.callerId ? ` (${view.callerId})` : ""}</option>
              {view.numbers.map((n) => <option key={n.number} value={n.number}>{n.number}{n.label && n.label !== n.number ? ` · ${n.label}` : ""} ({KIND[n.kind]})</option>)}
            </select>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
