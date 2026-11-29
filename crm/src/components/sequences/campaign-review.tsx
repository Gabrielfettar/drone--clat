"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

type Preview = { html: string; text: string; subject: string; hash: string; tested: boolean; approved: boolean; testRecipient: string; accountId: string };
export function CampaignReviewPanel({ id, steps, accounts, manualHash }: { id: string; steps: { index: number; subject: string }[]; accounts: { id: string; name: string }[]; manualHash?: string }) {
  const router = useRouter();
  const [step, setStep] = useState(steps[0]?.index ?? 0);
  const [accountId, setAccountId] = useState(accounts[0]?.id ?? "");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [checked, setChecked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    if (manualHash) return;
    const controller = new AbortController();
    setPreview(null); setChecked(false); setError("");
    fetch(`/api/sequences/${id}/preview?step=${step}&accountId=${encodeURIComponent(accountId)}`, { signal: controller.signal }).then(async (res) => { const body = await res.json(); if (!res.ok) throw new Error(body.error ?? "Aperçu indisponible"); return body; }).then(setPreview).catch((e) => { if (!controller.signal.aborted) setError(e instanceof Error ? e.message : "Aperçu indisponible"); });
    return () => controller.abort();
  }, [id, step, accountId, manualHash]);
  async function test() {
    if (!preview || !window.confirm(`Envoyer un email réel de test de cette étape à ${preview.testRecipient} depuis la boîte choisie ? Aucun prospect ne sera contacté.`)) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/sequences/${id}/test`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ step, accountId: preview.accountId, hash: preview.hash, confirmed: true }) });
      const result = await res.json();
      if (!res.ok) throw new Error(result.error ?? "Test impossible");
      toast.success(`Email test envoyé à ${result.recipient}. Vérifiez son rendu dans votre messagerie.`);
    } catch (e) { toast.error(e instanceof Error ? e.message : "Test impossible"); }
    finally { setBusy(false); router.refresh(); }
  }
  async function approve() {
    if ((!preview && !manualHash) || !checked || !window.confirm("Valider cette campagne et autoriser les envois aux prospects inscrits, selon ses délais, quotas et horaires ?")) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/sequences/${id}/approve`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ hash: preview?.hash ?? manualHash, confirmed: true }) });
      const result = await res.json();
      if (!res.ok) throw new Error(result.error ?? "Validation impossible");
      toast.success("Campagne validée et lancée. Les envois restent espacés et respectent les horaires.");
    } catch (e) { toast.error(e instanceof Error ? e.message : "Validation impossible"); }
    finally { setBusy(false); router.refresh(); }
  }
  if (manualHash) return <Card><CardHeader><CardTitle className="text-base">Validation des étapes manuelles</CardTitle></CardHeader><CardContent className="space-y-3"><p className="text-sm text-muted-foreground">Cette séquence ne comporte aucun email. Relisez les tâches d’appel et LinkedIn ; aucun test SMTP n’est requis.</p><label className="flex gap-2 text-sm"><input type="checkbox" checked={checked} disabled={busy} onChange={(e) => setChecked(e.target.checked)} />J’ai vérifié toutes les étapes et les destinataires.</label><Button disabled={busy || !checked} onClick={approve}>Valider et lancer les tâches</Button></CardContent></Card>;
  return <Card><CardHeader><CardTitle className="text-base">Aperçu, test et validation avant lancement</CardTitle></CardHeader><CardContent className="space-y-4">
    <p className="text-sm text-muted-foreground">Relisez chaque étape avec la signature réelle de chaque boîte. Les exemples utilisent un prospect fictif, sans pièce jointe spécifique au client. Les modifications doivent être enregistrées pour apparaître ici.</p>
    <div className="grid gap-3 sm:grid-cols-2"><select aria-label="Étape à prévisualiser" disabled={busy} value={step} onChange={(e) => { setPreview(null); setStep(Number(e.target.value)); }} className="h-10 rounded-md border bg-background px-3 text-sm">{steps.map((item) => <option key={item.index} value={item.index}>Email {item.index + 1} — {item.subject || "Relance dans le même fil"}</option>)}</select><select aria-label="Boîte du test" disabled={busy} value={accountId} onChange={(e) => { setPreview(null); setAccountId(e.target.value); }} className="h-10 rounded-md border bg-background px-3 text-sm">{accounts.map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}</select></div>
    {error && <p role="alert" className="text-sm text-rose-700">{error}</p>}
    {preview && <><p className="text-sm font-medium">Objet : {preview.subject}</p><iframe title="Email tel que préparé pour l’envoi" sandbox="" referrerPolicy="no-referrer" srcDoc={preview.html} className="h-[580px] w-full rounded-lg border bg-white" /><details className="text-xs text-muted-foreground"><summary className="cursor-pointer">Version texte alternative</summary><p className="mt-2 whitespace-pre-wrap">{preview.text}</p></details><div className="flex flex-wrap items-center gap-3"><Button type="button" variant="outline" disabled={busy || !preview.testRecipient} onClick={test}>Envoyer un test à {preview.testRecipient || "mon adresse"}</Button><span className={`text-xs ${preview.tested ? "text-emerald-700" : "text-amber-700"}`}>{preview.tested ? "Version actuelle testée" : "Test requis pour cette version"}</span></div>{preview.approved ? <p className="text-sm text-emerald-700">Cette version est validée. Toute modification du contenu, du design ou des boîtes demandera un nouveau test.</p> : <><label className="flex gap-2 text-sm"><input type="checkbox" checked={checked} disabled={busy} onChange={(e) => setChecked(e.target.checked)} />J’ai vérifié le test reçu, tous les messages et relances, les liens, la marque et les destinataires.</label><Button type="button" disabled={busy || !preview.tested || !checked} onClick={approve}>Valider et lancer la campagne</Button></>}</>}
  </CardContent></Card>;
}
