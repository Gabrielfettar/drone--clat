import { FileText, Paperclip } from "lucide-react";
import { kindLabel, type DocKind } from "@/lib/compliance-catalog";
import { docState, type CoverageRow } from "@/lib/compliance-core";
import { StatePill, fmtDate } from "@/components/compliance/state-pill";
import { DocActions } from "@/components/compliance/doc-actions";
import { UploadDocumentDialog, type KindOption } from "@/components/compliance/upload-document-dialog";

export type PanelDoc = {
  id: string; kind: string; title: string; reference: string | null; issuer: string | null; expiresAt: Date | null; status: "PENDING" | "VALID" | "REJECTED" | "ARCHIVED";
  visibleToClient: boolean; visibleToTeam: boolean; fileName: string | null; rejectReason: string | null; createdAt: Date;
};

const toOption = (k: DocKind): KindOption => ({ id: k.id, label: k.label, hint: k.hint, validityMonths: k.validityMonths });

/** Une ligne de document : état, échéance, fichier, actions. */
export function DocLine({ doc, label, state, manage, showClient = true, missingKind, upload }: {
  doc: PanelDoc | null; label: string; state: ReturnType<typeof docState> | "missing"; manage: boolean; showClient?: boolean;
  missingKind?: DocKind; upload?: { endpoint: string; target: Record<string, string>; staff: boolean };
}) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3">
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-medium"><StatePill state={state} /> <span className="min-w-0 break-words">{label}</span></p>
        <p className="mt-0.5 text-xs text-muted-foreground">
          {doc ? [doc.reference && `N° ${doc.reference}`, doc.issuer, doc.expiresAt ? `jusqu’au ${fmtDate(doc.expiresAt)}` : "sans échéance", doc.status === "REJECTED" && doc.rejectReason ? `refusé : ${doc.rejectReason}` : null].filter(Boolean).join(" · ") : missingKind?.hint ?? "Aucun document déposé"}
        </p>
      </div>
      <div className="flex items-center gap-1.5">
        {doc?.fileName && <a href={`/api/documents/${doc.id}/file`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs text-sky-700 hover:bg-sky-500/10"><Paperclip className="h-3.5 w-3.5" /> Ouvrir</a>}
        {(["missing", "expired", "expiring", "rejected"].includes(state)) && upload && missingKind && (upload.staff || missingKind.selfUpload) && (
          <UploadDocumentDialog endpoint={upload.endpoint} target={upload.target} staff={upload.staff} kinds={[toOption(missingKind)]} label={doc ? "Renouveler" : "Déposer"} variant={doc ? "ghost" : "outline"} />
        )}
        {doc && manage && <DocActions id={doc.id} status={doc.status} visibleToClient={doc.visibleToClient} visibleToTeam={doc.visibleToTeam} showClient={showClient} />}
      </div>
    </div>
  );
}

/** Dossier d'une cible : pièces attendues d'abord, puis les autres documents. */
export function CoveragePanel({ rows, extra, kinds, manage, upload, showClient = true, emptyExtra }: {
  rows: CoverageRow<PanelDoc>[]; extra: PanelDoc[]; kinds: DocKind[]; manage: boolean; showClient?: boolean; emptyExtra?: string;
  upload?: { endpoint: string; target: Record<string, string>; staff: boolean };
}) {
  return (
    <div className="space-y-4">
      <div className="overflow-hidden rounded-xl border border-black/5 bg-card">
        <div className="flex items-center justify-between gap-3 border-b border-black/5 px-4 py-2.5">
          <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Pièces attendues</p>
          {upload && <UploadDocumentDialog endpoint={upload.endpoint} target={upload.target} staff={upload.staff} kinds={kinds.map(toOption)} label="Autre document" variant="ghost" />}
        </div>
        <div className="divide-y divide-black/5">
          {rows.map((r) => <DocLine key={r.kind.id} doc={r.doc} label={r.kind.label} state={r.state} manage={manage} showClient={showClient} missingKind={r.kind} upload={upload} />)}
          {rows.length === 0 && <p className="px-4 py-6 text-sm text-muted-foreground">Aucune pièce obligatoire pour cette fiche.</p>}
        </div>
      </div>
      {(extra.length > 0 || emptyExtra) && (
        <div className="overflow-hidden rounded-xl border border-black/5 bg-card">
          <p className="border-b border-black/5 px-4 py-2.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Autres documents</p>
          <div className="divide-y divide-black/5">
            {extra.map((d) => <DocLine key={d.id} doc={d} label={d.title || kindLabel(d.kind)} state={docState(d)} manage={manage} showClient={showClient} />)}
            {extra.length === 0 && <p className="flex items-center gap-2 px-4 py-6 text-sm text-muted-foreground"><FileText className="h-4 w-4" /> {emptyExtra}</p>}
          </div>
        </div>
      )}
    </div>
  );
}
