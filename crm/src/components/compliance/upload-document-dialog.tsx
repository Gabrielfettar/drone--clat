"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { FileUp, Loader2, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { selectClass } from "@/components/leads/edit-property-dialog";

export type KindOption = { id: string; label: string; hint?: string; validityMonths?: number };
type Target = { userId?: string; droneId?: string; leadId?: string; interventionId?: string };

/**
 * Dépôt d'un document (photo prise au téléphone ou PDF). Sert au bureau (validé d'office),
 * au pilote (/api/my/documents) et au client (/api/client/documents), qui passent « à vérifier ».
 */
export function UploadDocumentDialog({
  endpoint = "/api/compliance/documents", target = {}, kinds, defaultKind, label = "Déposer", variant = "outline", staff = true, size = "sm",
}: {
  endpoint?: string; target?: Target; kinds: KindOption[]; defaultKind?: string; label?: string;
  variant?: "outline" | "default" | "ghost"; staff?: boolean; size?: "sm" | "default";
}) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [kind, setKind] = React.useState(defaultKind ?? kinds[0]?.id ?? "");
  const [issuedAt, setIssuedAt] = React.useState("");
  const [expiresAt, setExpiresAt] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const formRef = React.useRef<HTMLFormElement>(null);
  React.useEffect(() => { if (open) { setKind(defaultKind ?? kinds[0]?.id ?? ""); setIssuedAt(""); setExpiresAt(""); } }, [open, defaultKind, kinds]);
  const current = kinds.find((k) => k.id === kind);

  // Échéance proposée d'après la durée habituelle du document
  React.useEffect(() => {
    if (!issuedAt || !current?.validityMonths) return;
    const d = new Date(issuedAt);
    d.setMonth(d.getMonth() + current.validityMonths);
    setExpiresAt(d.toISOString().slice(0, 10));
  }, [issuedAt, current?.validityMonths]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const fd = new FormData(formRef.current!);
    for (const [k, v] of Object.entries(target)) if (v) fd.set(k, v);
    const file = fd.get("file");
    if (file instanceof File && file.size > 10 * 1024 * 1024) return toast.error("Fichier trop lourd (10 Mo maximum)");
    setBusy(true);
    const res = await fetch(endpoint, { method: "POST", body: fd });
    const json = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) return toast.error(json.error ?? "Dépôt impossible", json.issues ? { description: json.issues.join(" · ") } : undefined);
    toast.success(staff ? "Document enregistré" : "Document envoyé : l'équipe le vérifie");
    setOpen(false);
    router.refresh();
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button type="button" size={size} variant={variant} className="gap-1.5"><Upload className="h-3.5 w-3.5" /> {label}</Button>
      </DialogTrigger>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Déposer un document</DialogTitle>
          <DialogDescription>PDF ou photo, 10 Mo maximum.{staff ? "" : " L'équipe Drone Éclat le vérifie avant qu'il compte."}</DialogDescription>
        </DialogHeader>
        <form ref={formRef} onSubmit={submit} className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="doc-kind">Document</Label>
            <select id="doc-kind" name="kind" className={selectClass} value={kind} onChange={(e) => setKind(e.target.value)} disabled={kinds.length === 1}>
              {kinds.map((k) => <option key={k.id} value={k.id}>{k.label}</option>)}
            </select>
            {kinds.length === 1 && <input type="hidden" name="kind" value={kind} />}
            {current?.hint && <p className="text-xs text-muted-foreground">{current.hint}</p>}
          </div>
          <label className="flex cursor-pointer items-center gap-3 rounded-lg border border-dashed border-black/15 p-4 text-sm hover:bg-black/[0.02]">
            <FileUp className="h-5 w-5 text-gold-500" />
            <input name="file" type="file" accept="application/pdf,image/*,.doc,.docx,.xlsx" capture={undefined} className="min-w-0 flex-1 text-xs file:mr-3 file:rounded-md file:border-0 file:bg-navy-900 file:px-3 file:py-1.5 file:text-xs file:text-white" required={!staff} />
          </label>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5"><Label htmlFor="doc-ref">N° (contrat, certificat…)</Label><Input id="doc-ref" name="reference" maxLength={120} /></div>
            <div className="space-y-1.5"><Label htmlFor="doc-issuer">Délivré par</Label><Input id="doc-issuer" name="issuer" maxLength={160} placeholder="Assureur, organisme…" /></div>
            <div className="space-y-1.5"><Label htmlFor="doc-issued">Date de délivrance</Label><Input id="doc-issued" name="issuedAt" type="date" value={issuedAt} onChange={(e) => setIssuedAt(e.target.value)} /></div>
            <div className="space-y-1.5"><Label htmlFor="doc-expires">Valable jusqu’au</Label><Input id="doc-expires" name="expiresAt" type="date" value={expiresAt} onChange={(e) => setExpiresAt(e.target.value)} /></div>
          </div>
          {staff && (
            <>
              <div className="space-y-1.5"><Label htmlFor="doc-title">Intitulé (facultatif)</Label><Input id="doc-title" name="title" maxLength={200} placeholder={current?.label} /></div>
              <div className="space-y-1.5"><Label htmlFor="doc-notes">Note interne</Label><Textarea id="doc-notes" name="notes" rows={2} maxLength={4000} /></div>
            </>
          )}
          <div className="flex justify-end gap-2 pt-1">
            <Button type="button" variant="ghost" onClick={() => setOpen(false)}>Annuler</Button>
            <Button type="submit" disabled={busy || !kind}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />} Envoyer</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
