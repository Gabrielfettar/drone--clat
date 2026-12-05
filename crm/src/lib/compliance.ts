import { z } from "zod";
import { prisma } from "@/lib/db";
import { can } from "@/lib/permissions";
import { ApiError } from "@/lib/api-helpers";
import { findKind, type DocScope } from "@/lib/compliance-catalog";
import { nextAlertStage, suggestedExpiry, supersededBy, type DocLike } from "@/lib/compliance-core";
import { assignedTo } from "@/lib/team";
import type { Prisma, Role } from "@prisma/client";

/**
 * Documents de conformité : dépôt (multipart), droits de lecture document par document,
 * archivage des versions remplacées et alertes d'échéance.
 */

export const MAX_FILE_BYTES = 10 * 1024 * 1024;
const ALLOWED_TYPES = /^(application\/pdf|image\/(png|jpe?g|webp|heic|heif)|application\/vnd\.openxmlformats-officedocument\.(wordprocessingml\.document|spreadsheetml\.sheet)|application\/msword|text\/plain)$/;

/** Champs sans le fichier : jamais le contenu dans les listes. */
export const DOC_LIST_SELECT = {
  id: true, scope: true, kind: true, title: true, reference: true, issuer: true, issuedAt: true, expiresAt: true, status: true,
  visibleToClient: true, visibleToTeam: true, fileName: true, contentType: true, size: true, notes: true, rejectReason: true, alertStage: true,
  userId: true, droneId: true, leadId: true, interventionId: true, createdAt: true, reviewedAt: true,
  uploadedBy: { select: { id: true, name: true, role: true } },
} satisfies Prisma.ComplianceDocumentSelect;

const dateField = z.string().trim().max(40).optional().nullable().transform((v, ctx) => {
  if (!v) return null;
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) { ctx.addIssue({ code: "custom", message: "Date invalide" }); return z.NEVER; }
  return d;
});
const opt = (max: number) => z.string().trim().max(max).optional().nullable().transform((v) => v || null);
const bool = z.union([z.boolean(), z.enum(["true", "false", "on", "1", "0"])]).optional().transform((v) => v === undefined ? undefined : v === true || v === "true" || v === "on" || v === "1");

export const docFields = z.object({
  kind: z.string().max(60),
  title: opt(200),
  reference: opt(120),
  issuer: opt(160),
  issuedAt: dateField,
  expiresAt: dateField,
  notes: opt(4000),
  visibleToClient: bool,
  visibleToTeam: bool,
  userId: opt(64),
  droneId: opt(64),
  leadId: opt(64),
  interventionId: opt(64),
});

/** Lit un dépôt multipart : champs + fichier facultatif (10 Mo max, PDF, images, Office). */
export async function readUpload(req: Request) {
  const origin = req.headers.get("origin");
  if (origin && origin !== new URL(req.url).origin && origin !== process.env.NEXTAUTH_URL?.replace(/\/$/, "")) throw new ApiError("Origine refusée", 403);
  const length = Number(req.headers.get("content-length") ?? 0);
  if (length > MAX_FILE_BYTES + 200_000) throw new ApiError("Fichier trop lourd (10 Mo maximum)", 413);
  let form: FormData;
  try { form = await req.formData(); } catch { throw new ApiError("Formulaire illisible"); }
  const raw: Record<string, string> = {};
  for (const [k, v] of form.entries()) if (typeof v === "string") raw[k] = v;
  const fields = docFields.parse(raw);
  const file = form.get("file");
  let upload: { fileName: string; contentType: string; size: number; content: Buffer } | null = null;
  if (file && typeof file !== "string" && file.size > 0) {
    if (file.size > MAX_FILE_BYTES) throw new ApiError("Fichier trop lourd (10 Mo maximum)", 413);
    const type = file.type || "application/octet-stream";
    if (!ALLOWED_TYPES.test(type)) throw new ApiError("Format refusé : PDF, photo (JPG, PNG, HEIC) ou document Office");
    upload = { fileName: file.name.slice(0, 200) || "document", contentType: type, size: file.size, content: Buffer.from(await file.arrayBuffer()) };
  }
  return { fields, upload };
}

export function scopeOf(f: { userId?: string | null; droneId?: string | null; leadId?: string | null; interventionId?: string | null }): DocScope {
  if (f.interventionId) return "INTERVENTION";
  if (f.droneId) return "DRONE";
  if (f.userId) return "PERSON";
  if (f.leadId) return "CLIENT";
  return "COMPANY";
}

/** Crée un document ; un type inconnu ou d'une autre cible est refusé. */
export async function createDocument(input: {
  fields: z.infer<typeof docFields>;
  upload: Awaited<ReturnType<typeof readUpload>>["upload"];
  status: "PENDING" | "VALID";
  uploadedById: string;
}) {
  const { fields, upload } = input;
  const target = { userId: fields.userId, droneId: fields.droneId, leadId: fields.interventionId ? null : fields.leadId, interventionId: fields.interventionId };
  const scope = scopeOf(target);
  const kind = findKind(fields.kind);
  if (!kind || kind.scope !== scope) throw new ApiError("Type de document inconnu pour cette fiche");
  if (!upload && !fields.reference) throw new ApiError("Joignez le fichier ou indiquez au moins le numéro du document");
  const expiresAt = fields.expiresAt ?? suggestedExpiry(kind.id, fields.issuedAt);
  const doc = await prisma.complianceDocument.create({
    data: {
      scope, kind: kind.id, title: fields.title || kind.label, reference: fields.reference, issuer: fields.issuer,
      issuedAt: fields.issuedAt, expiresAt, notes: fields.notes, status: input.status,
      visibleToClient: fields.visibleToClient ?? Boolean(kind.defaultVisibleToClient),
      visibleToTeam: fields.visibleToTeam ?? Boolean(kind.defaultVisibleToTeam),
      ...target,
      ...(upload ?? {}),
      uploadedById: input.uploadedById,
      ...(input.status === "VALID" ? { reviewedById: input.uploadedById, reviewedAt: new Date() } : {}),
    },
    select: DOC_LIST_SELECT,
  });
  if (input.status === "VALID") await archiveSuperseded(doc);
  return doc;
}

/** Archive les versions plus anciennes du même document (ancienne attestation d'assurance…). */
export async function archiveSuperseded(doc: { kind: string; userId: string | null; droneId: string | null; leadId: string | null; interventionId: string | null; scope: string }) {
  const siblings = await prisma.complianceDocument.findMany({
    where: { kind: doc.kind, scope: doc.scope, userId: doc.userId, droneId: doc.droneId, leadId: doc.leadId, interventionId: doc.interventionId, status: "VALID" },
    select: { id: true, kind: true, status: true, expiresAt: true, createdAt: true },
  });
  const old = supersededBy(siblings);
  if (old.length) await prisma.complianceDocument.updateMany({ where: { id: { in: old } }, data: { status: "ARCHIVED" } });
}

type Viewer = { id: string; role: Role };

/**
 * Qui peut ouvrir un document :
 * - l'équipe du bureau (lecture conformité) : tout ;
 * - le pilote : ses propres documents, ceux de l'entreprise et des drones marqués « équipe »,
 *   et ceux des chantiers qui lui sont confiés ;
 * - le client : ceux de sa fiche marqués « visible client », et ceux de l'entreprise marqués pour les clients
 *   (attestation d'assurance, CGV).
 */
export async function canOpenDocument(viewer: Viewer, doc: { scope: string; userId: string | null; leadId: string | null; interventionId: string | null; visibleToClient: boolean; visibleToTeam: boolean; status: string }) {
  if (can(viewer.role, "compliance.read")) return true;
  if (doc.status === "ARCHIVED" && viewer.role !== "FIELD") return false;
  if (viewer.role === "FIELD") {
    if (doc.userId === viewer.id) return true;
    if ((doc.scope === "COMPANY" || doc.scope === "DRONE") && doc.visibleToTeam && doc.status === "VALID") return true;
    if (doc.interventionId && doc.visibleToTeam) {
      const mine = await prisma.intervention.count({ where: { id: doc.interventionId, ...assignedTo(viewer.id) } });
      return mine > 0;
    }
    return false;
  }
  if (viewer.role === "CLIENT") {
    if (!doc.visibleToClient) return false;
    if (doc.scope === "COMPANY") return doc.status === "VALID";
    const me = await prisma.user.findUnique({ where: { id: viewer.id }, select: { clientLeadId: true } });
    if (!me?.clientLeadId) return false;
    if (doc.leadId === me.clientLeadId) return true;
    if (doc.interventionId) return (await prisma.intervention.count({ where: { id: doc.interventionId, leadId: me.clientLeadId } })) > 0;
    return false;
  }
  return false;
}

/** Fiche client rattachée au compte CLIENT connecté (sinon erreur). */
export async function clientLeadOf(userId: string) {
  const me = await prisma.user.findUnique({ where: { id: userId }, select: { clientLeadId: true, isActive: true } });
  if (!me?.isActive || !me.clientLeadId) throw new ApiError("Compte client non rattaché à une fiche", 403);
  return me.clientLeadId;
}

/** Destinataire des alertes : secrétariat d'abord, sinon un administrateur. */
export async function complianceOwnerId() {
  const u = await prisma.user.findFirst({ where: { isActive: true, role: { in: ["SECRETARY", "ADMIN", "SUPER_ADMIN"] } }, orderBy: [{ role: "desc" }, { createdAt: "asc" }], select: { id: true, role: true } });
  return u?.id ?? null;
}

/**
 * Étape du cycle automatique : une tâche par document qui expire dans 30 jours, puis à l'expiration.
 * Pas de doublon : `alertStage` retient la dernière alerte envoyée.
 */
export async function runComplianceAlerts(now = new Date()) {
  const soon = new Date(now.getTime() + 31 * 86_400_000);
  const docs = await prisma.complianceDocument.findMany({
    where: { status: "VALID", expiresAt: { not: null, lte: soon }, alertStage: { lt: 2 } },
    select: { id: true, kind: true, title: true, status: true, expiresAt: true, alertStage: true, scope: true, leadId: true, user: { select: { name: true } }, drone: { select: { name: true } } },
    take: 200,
  });
  const ownerId = await complianceOwnerId();
  let created = 0;
  for (const d of docs) {
    const stage = nextAlertStage(d as DocLike, now);
    if (!stage) continue;
    // Les documents clients (devis, photos…) n'ont pas d'échéance à suivre
    if (d.scope !== "CLIENT" && ownerId) {
      const who = d.user?.name ?? d.drone?.name ?? (d.scope === "COMPANY" ? "Entreprise" : "");
      const day = d.expiresAt!.toLocaleDateString("fr-FR", { timeZone: "Europe/Paris" });
      await prisma.task.create({
        data: {
          title: stage === 2 ? `Document expiré : ${d.title}${who ? ` (${who})` : ""}` : `À renouveler avant le ${day} : ${d.title}${who ? ` (${who})` : ""}`,
          description: `Déposez la nouvelle version dans Conformité. Échéance : ${day}.`,
          priority: stage === 2 ? "URGENT" : "HIGH",
          dueAt: stage === 2 ? now : new Date(Math.max(now.getTime(), d.expiresAt!.getTime() - 7 * 86_400_000)),
          ownerId, creatorId: ownerId,
          externalId: `compliance:${d.id}:${stage}`,
        },
      }).then(() => { created++; }).catch(() => {});
    }
    await prisma.complianceDocument.update({ where: { id: d.id }, data: { alertStage: stage } });
  }
  return { checked: docs.length, tasks: created };
}

// ─── Lecture pour les pages ─────────────────────────────────────────────────

export const PANEL_SELECT = {
  id: true, kind: true, title: true, reference: true, issuer: true, expiresAt: true, status: true,
  visibleToClient: true, visibleToTeam: true, fileName: true, rejectReason: true, createdAt: true,
} satisfies Prisma.ComplianceDocumentSelect;

export function docsWhere(where: Prisma.ComplianceDocumentWhereInput) {
  return prisma.complianceDocument.findMany({ where: { status: { not: "ARCHIVED" }, ...where }, orderBy: { createdAt: "desc" }, select: PANEL_SELECT, take: 300 });
}

export const companyDocs = () => docsWhere({ scope: "COMPANY" });

/** Contrôle d'un chantier : entreprise + pilote responsable + drone, à la date prévue. */
export async function readinessOf(i: { scheduledAt: Date | null; pilotId: string | null; droneId: string | null }) {
  const { interventionReadiness } = await import("@/lib/compliance-core");
  const [company, pilot, drone] = await Promise.all([
    companyDocs(),
    i.pilotId ? prisma.user.findUnique({ where: { id: i.pilotId }, select: { name: true, isContractor: true, complianceDocs: { where: { status: { not: "ARCHIVED" } }, select: PANEL_SELECT } } }) : null,
    i.droneId ? prisma.drone.findUnique({ where: { id: i.droneId }, select: { name: true, status: true, documents: { where: { status: { not: "ARCHIVED" } }, select: PANEL_SELECT } } }) : null,
  ]);
  return interventionReadiness({
    at: i.scheduledAt,
    company,
    pilot: pilot ? { name: pilot.name ?? "Pilote", isContractor: pilot.isContractor, docs: pilot.complianceDocs } : null,
    drone: drone ? { name: drone.name, status: drone.status, docs: drone.documents } : null,
  });
}
