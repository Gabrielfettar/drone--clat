import { FileText, Paperclip } from "lucide-react";
import { prisma } from "@/lib/db";
import { auth } from "@/lib/auth";
import { kindsFor, kindLabel } from "@/lib/compliance-catalog";
import { UploadDocumentDialog } from "@/components/compliance/upload-document-dialog";
import { StatePill, fmtDate } from "@/components/compliance/state-pill";

/** Documents du client : ceux que l'équipe partage et ceux qu'il dépose. */
export default async function ClientDocuments() {
  const session = await auth();
  const me = await prisma.user.findUnique({ where: { id: session!.user.id }, select: { clientLeadId: true } });
  const leadId = me!.clientLeadId!;
  const docs = await prisma.complianceDocument.findMany({
    where: { visibleToClient: true, status: { not: "ARCHIVED" }, OR: [{ leadId }, { intervention: { leadId } }, { scope: "COMPANY", status: "VALID" }] },
    orderBy: [{ scope: "desc" }, { createdAt: "desc" }], take: 100,
    select: { id: true, kind: true, title: true, scope: true, status: true, fileName: true, expiresAt: true, createdAt: true, rejectReason: true, uploadedById: true },
  });
  const mine = docs.filter((d) => d.scope !== "COMPANY");
  const company = docs.filter((d) => d.scope === "COMPANY");
  const kinds = kindsFor("CLIENT").filter((k) => k.selfUpload).map((k) => ({ id: k.id, label: k.label, hint: k.hint }));
  const Row = ({ d }: { d: (typeof docs)[number] }) => (
    <div className="flex items-center gap-3 px-4 py-3">
      <FileText className="h-4 w-4 shrink-0 text-muted-foreground" />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">{d.title || kindLabel(d.kind)}</p>
        <p className="text-xs text-muted-foreground">{d.uploadedById === session!.user.id ? "Envoyé par vous" : "Partagé par Drone Éclat"} · {fmtDate(d.createdAt)}{d.status === "REJECTED" && d.rejectReason ? ` · à refaire : ${d.rejectReason}` : ""}</p>
      </div>
      {d.status === "PENDING" && <StatePill state="pending" />}
      {d.status === "REJECTED" && <StatePill state="rejected" />}
      {d.fileName && <a href={`/api/documents/${d.id}/file`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs text-sky-700 hover:bg-sky-500/10"><Paperclip className="h-3.5 w-3.5" /> Ouvrir</a>}
    </div>
  );
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight">Documents</h1>
          <p className="text-sm text-muted-foreground">Attestation de TVA, accord du syndic, photos : envoyez-les ici, nous les vérifions.</p>
        </div>
        <UploadDocumentDialog endpoint="/api/client/documents" kinds={kinds} staff={false} label="Envoyer un document" variant="default" size="default" />
      </div>
      <section className="space-y-2">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Mon dossier</h2>
        <div className="divide-y divide-black/5 rounded-2xl border border-black/5 bg-card">
          {mine.length === 0 ? <p className="p-4 text-sm text-muted-foreground">Aucun document pour l’instant.</p> : mine.map((d) => <Row key={d.id} d={d} />)}
        </div>
      </section>
      {company.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Drone Éclat</h2>
          <div className="divide-y divide-black/5 rounded-2xl border border-black/5 bg-card">{company.map((d) => <Row key={d.id} d={d} />)}</div>
        </section>
      )}
    </div>
  );
}
