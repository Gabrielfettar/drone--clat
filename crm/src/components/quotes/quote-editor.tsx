"use client";
import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ArrowDown, ArrowUp, Check, Copy, Download, Eye, FileX, Loader2, Plus, Save, Send, Trash2, X, Copy as CopyIcon, HardHat, ThumbsUp, ThumbsDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { computeTotals, euros, parseEurosToCents, VAT_RATES } from "@/lib/quote-math";

type Line = { key: string; label: string; description: string; quantity: string; unit: string; price: string; discountPct: string };
export type EditorQuote = {
  id: string; number: string; status: "DRAFT" | "SENT" | "ACCEPTED" | "DECLINED" | "CANCELED"; title: string;
  clientName: string; clientCompany: string | null; clientEmail: string | null; clientPhone: string | null; clientAddress: string | null;
  siteAddress: string | null; sitePostalCode: string | null; siteCity: string | null;
  vatRate: number; discountPct: number; validUntil: string; conditions: string | null; internalNote: string | null;
  publicUrl: string; sentAt: string | null; acceptedAt: string | null; acceptedName: string | null; declineReason: string | null;
  lead: { id: string; name: string } | null; interventionId: string | null;
  lines: { label: string; description: string | null; quantity: number; unit: string; unitPriceCents: number; discountPct: number }[];
};

const UNITS = ["m²", "forfait", "ml", "heure", "jour", "unité"];
const num = (s: string) => Number(String(s).replace(",", ".")) || 0;
const toLine = (l: EditorQuote["lines"][number], i: number): Line => ({
  key: `${i}-${Math.random().toString(36).slice(2, 7)}`, label: l.label, description: l.description ?? "", quantity: String(l.quantity).replace(".", ","),
  unit: l.unit, price: (l.unitPriceCents / 100).toFixed(2).replace(".", ","), discountPct: l.discountPct ? String(l.discountPct) : "",
});

export function QuoteEditor({ quote, canWrite, blockers, vatFranchise }: { quote: EditorQuote; canWrite: boolean; blockers: string[]; vatFranchise: boolean }) {
  const router = useRouter();
  const editable = canWrite && quote.status === "DRAFT";
  const [f, setF] = React.useState({
    title: quote.title, clientName: quote.clientName, clientCompany: quote.clientCompany ?? "", clientEmail: quote.clientEmail ?? "", clientPhone: quote.clientPhone ?? "",
    clientAddress: quote.clientAddress ?? "", siteAddress: quote.siteAddress ?? "", sitePostalCode: quote.sitePostalCode ?? "", siteCity: quote.siteCity ?? "",
    vatRate: quote.vatRate, discountPct: quote.discountPct ? String(quote.discountPct) : "", validUntil: quote.validUntil.slice(0, 10),
    conditions: quote.conditions ?? "", internalNote: quote.internalNote ?? "",
  });
  const [lines, setLines] = React.useState<Line[]>(quote.lines.map(toLine));
  const [dirty, setDirty] = React.useState(false);
  const [busy, setBusy] = React.useState<string | null>(null);
  const [dialog, setDialog] = React.useState<null | "send" | "accept" | "decline">(null);
  const [message, setMessage] = React.useState("");
  const [acceptName, setAcceptName] = React.useState(quote.clientName);
  const [reason, setReason] = React.useState("");

  const set = (k: keyof typeof f, v: string | number) => { setF((s) => ({ ...s, [k]: v })); setDirty(true); };
  const setLine = (i: number, k: keyof Line, v: string) => { setLines((ls) => ls.map((l, j) => (j === i ? { ...l, [k]: v } : l))); setDirty(true); };
  const move = (i: number, d: -1 | 1) => { setLines((ls) => { const n = [...ls]; const [x] = n.splice(i, 1); n.splice(i + d, 0, x); return n; }); setDirty(true); };

  const parsed = lines.map((l) => ({ quantity: num(l.quantity), unitPriceCents: parseEurosToCents(l.price), discountPct: num(l.discountPct) }));
  const totals = computeTotals(parsed, num(f.discountPct), f.vatRate);

  async function call(path: string, init: RequestInit, label: string) {
    setBusy(label);
    try {
      const res = await fetch(path, { ...init, headers: { "Content-Type": "application/json" } });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.issues?.join(" · ") || j.error || "Opération impossible");
      return j;
    } catch (e) {
      toast.error((e as Error).message, { duration: 8000 });
      return null;
    } finally {
      setBusy(null);
    }
  }

  async function save(silent = false) {
    if (lines.some((l) => !l.label.trim())) { toast.error("Chaque ligne doit avoir un libellé"); return false; }
    const body = {
      ...f,
      clientCompany: f.clientCompany || null, clientEmail: f.clientEmail || null, clientPhone: f.clientPhone || null, clientAddress: f.clientAddress || null,
      siteAddress: f.siteAddress || null, sitePostalCode: f.sitePostalCode || null, siteCity: f.siteCity || null,
      conditions: f.conditions || null, internalNote: f.internalNote || null,
      discountPct: num(f.discountPct), validUntil: new Date(`${f.validUntil}T12:00:00`).toISOString(),
      lines: lines.map((l, i) => ({ label: l.label.trim(), description: l.description.trim() || null, unit: l.unit, ...parsed[i] })),
    };
    const r = await call(`/api/quotes/${quote.id}`, { method: "PATCH", body: JSON.stringify(body) }, "save");
    if (!r) return false;
    setDirty(false);
    if (!silent) toast.success("Devis enregistré");
    router.refresh();
    return true;
  }

  async function action(payload: Record<string, unknown>, label: string, success: string) {
    const r = await call(`/api/quotes/${quote.id}/action`, { method: "POST", body: JSON.stringify(payload) }, label);
    if (!r) return;
    toast.success(success);
    setDialog(null);
    if (r.id) router.push(`/quotes/${r.id}`);
    else router.refresh();
  }

  async function send() {
    if (dirty && !(await save(true))) return;
    const r = await call(`/api/quotes/${quote.id}/send`, { method: "POST", body: JSON.stringify({ message: message || null }) }, "send");
    if (!r) return;
    toast.success(`Devis envoyé à ${f.clientEmail} depuis ${r.from}`);
    setDialog(null);
    router.refresh();
  }

  async function remove() {
    if (!window.confirm(`Supprimer le brouillon ${quote.number} ?`)) return;
    const r = await call(`/api/quotes/${quote.id}`, { method: "DELETE" }, "delete");
    if (r) { toast.success("Brouillon supprimé"); router.push(quote.lead ? `/leads/${quote.lead.id}` : "/quotes"); }
  }

  const field = (k: keyof typeof f, label: string, opts: { type?: string; placeholder?: string } = {}) => (
    <div className="space-y-1">
      <Label className="text-xs">{label}</Label>
      <Input value={String(f[k])} type={opts.type} placeholder={opts.placeholder} disabled={!editable} onChange={(e) => set(k, e.target.value)} />
    </div>
  );

  return (
    <div className="space-y-6">
      {/* Barre d'actions */}
      <div className="flex flex-wrap items-center gap-2">
        {editable && <Button onClick={() => save()} disabled={!!busy || !dirty} variant={dirty ? "default" : "outline"}>{busy === "save" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} Enregistrer</Button>}
        <Button variant="outline" asChild><a href={`/api/quotes/${quote.id}/pdf`} target="_blank" rel="noreferrer" onClick={(e) => { if (dirty) { e.preventDefault(); toast.message("Enregistrez d'abord pour voir le PDF à jour"); } }}><Eye className="h-4 w-4" /> Aperçu PDF</a></Button>
        <Button variant="outline" asChild><a href={`/api/quotes/${quote.id}/pdf?download`}><Download className="h-4 w-4" /> Télécharger</a></Button>
        {canWrite && ["DRAFT", "SENT"].includes(quote.status) && <Button onClick={() => setDialog("send")} disabled={!!busy || blockers.length > 0 || !f.clientEmail}><Send className="h-4 w-4" /> {quote.status === "SENT" ? "Renvoyer par e-mail" : "Envoyer par e-mail"}</Button>}
        {editable && <Button variant="outline" onClick={() => action({ action: "mark-sent" }, "mark", "Devis marqué comme envoyé")} disabled={!!busy || blockers.length > 0 || dirty}><Check className="h-4 w-4" /> Marquer envoyé</Button>}
        {canWrite && quote.status === "SENT" && <>
          <Button variant="outline" onClick={() => { navigator.clipboard.writeText(quote.publicUrl); toast.success("Lien du devis copié"); }}><Copy className="h-4 w-4" /> Copier le lien client</Button>
          <Button variant="outline" onClick={() => setDialog("accept")}><ThumbsUp className="h-4 w-4" /> Accepté</Button>
          <Button variant="outline" onClick={() => setDialog("decline")}><ThumbsDown className="h-4 w-4" /> Refusé</Button>
        </>}
        {canWrite && quote.status !== "DRAFT" && <Button variant="outline" onClick={() => action({ action: "duplicate" }, "dup", "Nouvelle version créée")} disabled={!!busy}><CopyIcon className="h-4 w-4" /> Nouvelle version</Button>}
        {canWrite && quote.status === "ACCEPTED" && (quote.interventionId
          ? <Button variant="outline" asChild><Link href={`/interventions/${quote.interventionId}`}><HardHat className="h-4 w-4" /> Voir le chantier</Link></Button>
          : <Button onClick={() => action({ action: "create-intervention" }, "int", "Chantier créé")}><HardHat className="h-4 w-4" /> Créer le chantier</Button>)}
        {canWrite && ["DRAFT", "SENT"].includes(quote.status) && quote.sentAt && <Button variant="ghost" onClick={() => window.confirm("Annuler ce devis ?") && action({ action: "cancel" }, "cancel", "Devis annulé")}><FileX className="h-4 w-4" /> Annuler</Button>}
        {editable && !quote.sentAt && <Button variant="ghost" onClick={remove} disabled={!!busy}><Trash2 className="h-4 w-4" /> Supprimer</Button>}
      </div>

      {canWrite && ["DRAFT", "SENT"].includes(quote.status) && blockers.length > 0 && (
        <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
          <p className="font-medium">Pas encore envoyable :</p>
          <ul className="mt-1 list-disc pl-5 text-muted-foreground">{blockers.map((b) => <li key={b}>{b}</li>)}</ul>
          {dirty && <p className="mt-1 text-xs text-muted-foreground">Enregistrez vos modifications pour mettre cette liste à jour.</p>}
        </div>
      )}
      {quote.status === "ACCEPTED" && <div className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 p-3 text-sm">Accepté par <strong>{quote.acceptedName}</strong>{quote.acceptedAt ? ` le ${new Date(quote.acceptedAt).toLocaleDateString("fr-FR")}` : ""}.</div>}
      {quote.status === "DECLINED" && <div className="rounded-lg border border-red-500/40 bg-red-500/10 p-3 text-sm">Refusé{quote.declineReason ? ` : ${quote.declineReason}` : "."}</div>}

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader><CardTitle className="text-sm">Objet et client</CardTitle></CardHeader>
          <CardContent className="grid gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2">{field("title", "Objet du devis")}</div>
            {field("clientName", "Nom du client")}
            {field("clientCompany", "Société (facultatif)")}
            {field("clientEmail", "E-mail", { type: "email" })}
            {field("clientPhone", "Téléphone")}
            <div className="space-y-1 sm:col-span-2">
              <Label className="text-xs">Adresse de facturation</Label>
              <Textarea rows={2} value={f.clientAddress} disabled={!editable} onChange={(e) => set("clientAddress", e.target.value)} />
            </div>
            {field("siteAddress", "Adresse du chantier")}
            <div className="grid grid-cols-3 gap-2">
              <div className="col-span-1">{field("sitePostalCode", "Code postal")}</div>
              <div className="col-span-2">{field("siteCity", "Commune")}</div>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle className="text-sm">Montants</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            <div className="space-y-1">
              <Label className="text-xs">TVA</Label>
              <select className="h-9 w-full rounded-lg border border-black/10 bg-secondary/40 px-3 text-sm disabled:opacity-60" value={f.vatRate} disabled={!editable} onChange={(e) => set("vatRate", Number(e.target.value))}>
                {VAT_RATES.map((r) => <option key={r} value={r}>{r === 0 ? "0 % (franchise, art. 293 B du CGI)" : `${String(r).replace(".", ",")} %${r === 10 ? " (logement de plus de 2 ans)" : ""}`}</option>)}
              </select>
              {vatFranchise && f.vatRate !== 0 && <p className="text-xs text-amber-600">L'entreprise est déclarée en franchise de TVA : choisissez 0 %.</p>}
            </div>
            {field("discountPct", "Remise globale (%)", { placeholder: "0" })}
            {field("validUntil", "Valable jusqu'au", { type: "date" })}
            <dl className="space-y-1 border-t border-black/5 pt-3 text-sm">
              {totals.discountCents > 0 && <><Row k="Sous-total HT" v={euros(totals.subtotalHtCents)} /><Row k="Remise" v={`− ${euros(totals.discountCents)}`} /></>}
              <Row k="Total HT" v={euros(totals.totalHtCents)} strong />
              <Row k={`TVA ${String(f.vatRate).replace(".", ",")} %`} v={euros(totals.totalVatCents)} />
              <Row k="Total TTC" v={euros(totals.totalTtcCents)} strong />
            </dl>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle className="text-sm">Lignes du devis</CardTitle>
          {editable && <Button size="sm" variant="outline" onClick={() => { setLines((ls) => [...ls, { key: Math.random().toString(36), label: "", description: "", quantity: "1", unit: "forfait", price: "0,00", discountPct: "" }]); setDirty(true); }}><Plus className="h-4 w-4" /> Ajouter une ligne</Button>}
        </CardHeader>
        <CardContent className="space-y-3">
          {lines.length === 0 && <p className="text-sm text-muted-foreground">Aucune ligne.</p>}
          {lines.map((l, i) => (
            <div key={l.key} className="grid gap-2 rounded-lg border border-black/5 bg-black/[0.02] p-3 md:grid-cols-12">
              <div className="space-y-2 md:col-span-5">
                <Input placeholder="Prestation (ex. Démoussage de toiture)" value={l.label} disabled={!editable} onChange={(e) => setLine(i, "label", e.target.value)} />
                <Textarea rows={2} placeholder="Détail (facultatif)" value={l.description} disabled={!editable} onChange={(e) => setLine(i, "description", e.target.value)} />
              </div>
              <div className="md:col-span-1"><Label className="text-[10px] text-muted-foreground">Qté</Label><Input inputMode="decimal" value={l.quantity} disabled={!editable} onChange={(e) => setLine(i, "quantity", e.target.value)} /></div>
              <div className="md:col-span-2"><Label className="text-[10px] text-muted-foreground">Unité</Label>
                <select className="h-9 w-full rounded-lg border border-black/10 bg-secondary/40 px-2 text-sm disabled:opacity-60" value={l.unit} disabled={!editable} onChange={(e) => setLine(i, "unit", e.target.value)}>
                  {[...new Set([...UNITS, l.unit])].map((u) => <option key={u}>{u}</option>)}
                </select></div>
              <div className="md:col-span-2"><Label className="text-[10px] text-muted-foreground">Prix unitaire HT (€)</Label><Input inputMode="decimal" value={l.price} disabled={!editable} onChange={(e) => setLine(i, "price", e.target.value)} /></div>
              <div className="md:col-span-1"><Label className="text-[10px] text-muted-foreground">Remise %</Label><Input inputMode="decimal" placeholder="0" value={l.discountPct} disabled={!editable} onChange={(e) => setLine(i, "discountPct", e.target.value)} /></div>
              <div className="flex flex-col items-end justify-between md:col-span-1">
                <span className="text-sm font-semibold">{euros(totals.lines[i] ?? 0)}</span>
                {editable && <div className="flex gap-1">
                  <button aria-label="Monter" disabled={i === 0} onClick={() => move(i, -1)} className="rounded p-1 hover:bg-black/5 disabled:opacity-30"><ArrowUp className="h-3.5 w-3.5" /></button>
                  <button aria-label="Descendre" disabled={i === lines.length - 1} onClick={() => move(i, 1)} className="rounded p-1 hover:bg-black/5 disabled:opacity-30"><ArrowDown className="h-3.5 w-3.5" /></button>
                  <button aria-label="Supprimer la ligne" onClick={() => { setLines((ls) => ls.filter((_, j) => j !== i)); setDirty(true); }} className="rounded p-1 hover:bg-black/5"><X className="h-3.5 w-3.5" /></button>
                </div>}
              </div>
            </div>
          ))}
        </CardContent>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle className="text-sm">Conditions (imprimées sur le devis)</CardTitle></CardHeader>
          <CardContent><Textarea rows={6} value={f.conditions} disabled={!editable} onChange={(e) => set("conditions", e.target.value)} /><p className="mt-1 text-xs text-muted-foreground">Une condition par ligne. Les conditions de paiement et la validité sont ajoutées automatiquement.</p></CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle className="text-sm">Note interne (jamais montrée au client)</CardTitle></CardHeader>
          <CardContent><Textarea rows={6} value={f.internalNote} disabled={!editable} onChange={(e) => set("internalNote", e.target.value)} /></CardContent>
        </Card>
      </div>

      <Dialog open={dialog === "send"} onOpenChange={(o) => !o && setDialog(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>Envoyer le devis {quote.number}</DialogTitle></DialogHeader>
          <p className="text-sm text-muted-foreground">À <strong>{f.clientEmail}</strong>, avec le PDF en pièce jointe et un lien pour l'accepter en ligne. Une relance est planifiée dans 5 jours.</p>
          <Textarea rows={5} placeholder="Message personnalisé (facultatif). Par défaut : « Veuillez trouver ci-joint notre devis… »" value={message} onChange={(e) => setMessage(e.target.value)} />
          <DialogFooter><Button variant="outline" onClick={() => setDialog(null)}>Annuler</Button><Button onClick={send} disabled={busy === "send"}>{busy === "send" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />} Envoyer</Button></DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={dialog === "accept"} onOpenChange={(o) => !o && setDialog(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>Noter l'accord du client</DialogTitle></DialogHeader>
          <p className="text-sm text-muted-foreground">À utiliser si le client a accepté par téléphone ou sur papier. Le chantier sera créé « à planifier ».</p>
          <div className="space-y-1"><Label className="text-xs">Nom de la personne qui a donné son accord</Label><Input value={acceptName} onChange={(e) => setAcceptName(e.target.value)} /></div>
          <DialogFooter><Button variant="outline" onClick={() => setDialog(null)}>Annuler</Button><Button onClick={() => action({ action: "accept", name: acceptName }, "accept", "Devis accepté, chantier créé")} disabled={acceptName.trim().length < 2 || !!busy}>Confirmer l'accord</Button></DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={dialog === "decline"} onOpenChange={(o) => !o && setDialog(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>Devis refusé</DialogTitle></DialogHeader>
          <Textarea rows={3} placeholder="Raison donnée par le client (prix, délai, autre prestataire…)" value={reason} onChange={(e) => setReason(e.target.value)} />
          <DialogFooter><Button variant="outline" onClick={() => setDialog(null)}>Annuler</Button><Button onClick={() => action({ action: "decline", reason: reason || undefined }, "decline", "Devis marqué refusé")} disabled={!!busy}>Confirmer</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Row({ k, v, strong }: { k: string; v: string; strong?: boolean }) {
  return <div className={`flex justify-between ${strong ? "font-semibold" : "text-muted-foreground"}`}><dt>{k}</dt><dd>{v}</dd></div>;
}
