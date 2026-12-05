import { FileText } from "lucide-react";
import { kindLabel, type DocKind } from "@/lib/compliance-catalog";
import { docState } from "@/lib/compliance-core";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { DocLine, type PanelDoc } from "@/components/compliance/coverage-panel";
import { UploadDocumentDialog } from "@/components/compliance/upload-document-dialog";

/** Documents d'une fiche client ou d'un chantier, avec dépôt. */
export function DocumentsCard({ title, docs, kinds, target, manage, canUpload, empty, showClient = true }: {
  title: string; docs: PanelDoc[]; kinds: DocKind[]; target: Record<string, string>; manage: boolean; canUpload: boolean; empty: string; showClient?: boolean;
}) {
  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0 pb-2">
        <CardTitle className="text-sm">{title}</CardTitle>
        {canUpload && <UploadDocumentDialog target={target} kinds={kinds.map((k) => ({ id: k.id, label: k.label, hint: k.hint, validityMonths: k.validityMonths }))} label="Ajouter" variant="ghost" />}
      </CardHeader>
      <CardContent className="p-0">
        {docs.length === 0 ? <p className="flex items-center gap-2 px-4 pb-4 text-sm text-muted-foreground"><FileText className="h-4 w-4" /> {empty}</p> : (
          <div className="divide-y divide-black/5 border-t border-black/5">
            {docs.map((d) => <DocLine key={d.id} doc={d} label={d.title || kindLabel(d.kind)} state={docState(d)} manage={manage} showClient={showClient} />)}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
