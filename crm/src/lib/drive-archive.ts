import { google, type drive_v3 } from "googleapis";
import { prisma } from "@/lib/db";
import { getGoogleAuthForUser } from "@/lib/google";
import { readState, writeState } from "@/lib/integration-state";

/**
 * Archives Flunter calls in Google Drive: one Google Doc per transcribed call,
 * under "<linked folder>/CRM — Appels/<entreprise ou prospect>/". The documents
 * are then indexed by the knowledge sync like any other Drive file.
 */

const STATE_ID = "drive";
const ROOT_NAME = "CRM — Appels";
const BATCH = 10;
const FOLDER = "application/vnd.google-apps.folder";
const DOC = "application/vnd.google-apps.document";

type ArchiveState = { folderId?: string; userId?: string; archiveFolderId?: string; byCompany?: Record<string, string> };

async function driveForUser(userId: string) {
  const auth = await getGoogleAuthForUser(userId);
  if (!auth) throw new Error("Compte Google non connecté");
  return google.drive({ version: "v3", auth });
}

async function ensureFolder(drive: drive_v3.Drive, name: string, parentId: string, cache: Map<string, string>) {
  const key = `${parentId}:${name}`;
  const known = cache.get(key);
  if (known) return known;
  const { data } = await drive.files.list({
    q: `'${parentId}' in parents and name = '${name.replace(/'/g, "\\'")}' and mimeType = '${FOLDER}' and trashed = false`,
    fields: "files(id)", supportsAllDrives: true, includeItemsFromAllDrives: true,
  });
  let id = data.files?.[0]?.id;
  if (!id) {
    const res = await drive.files.create({ requestBody: { name, mimeType: FOLDER, parents: [parentId] }, fields: "id", supportsAllDrives: true });
    id = res.data.id!;
  }
  cache.set(key, id);
  return id;
}

const clean = (s: string) => s.replace(/[\\/:*?"<>|]/g, "-").slice(0, 80);

const fmt = (d: Date) => d.toLocaleDateString("fr-FR", { timeZone: "Europe/Paris" });
const fmtTime = (d: Date) => d.toLocaleTimeString("fr-FR", { timeZone: "Europe/Paris", hour: "2-digit", minute: "2-digit" });

/** Archives transcribed calls that are not in Drive yet (max BATCH per run). */
export async function archiveCallsToDrive() {
  const state = await readState<ArchiveState>(STATE_ID, {});
  if (!state.folderId || !state.userId) return { skipped: "Aucun dossier Google Drive configuré" };

  const calls = await prisma.call.findMany({
    where: { transcript: { not: null }, driveFileId: null, source: "flunter" },
    orderBy: { createdAt: "desc" },
    take: BATCH,
    include: { lead: { select: { firstName: true, lastName: true, companyName: true, company: { select: { name: true } } } } },
  });
  if (!calls.length) return { archived: 0 };

  const drive = await driveForUser(state.userId);
  const folderCache = new Map<string, string>();
  const rootId = state.archiveFolderId ?? (await ensureFolder(drive, ROOT_NAME, state.folderId, folderCache));
  const results = { archived: 0, errors: 0 };

  for (const call of calls) {
    try {
      const owner = call.lead.company?.name || call.lead.companyName || `${call.lead.firstName} ${call.lead.lastName}`;
      const parentId = await ensureFolder(drive, clean(owner), rootId, folderCache);
      const title = `${fmt(call.createdAt)} — ${call.lead.firstName} ${call.lead.lastName} (${Math.round(call.duration / 60)} min)`;
      const body = [
        `APPEL FLUNTER — ${title}`,
        `Prospect : ${call.lead.firstName} ${call.lead.lastName} — ${owner}`,
        `Date : ${fmt(call.createdAt)} ${fmtTime(call.createdAt)} · Durée : ${Math.round(call.duration / 60)} min`,
        call.outcomeLabel || call.outcome ? `Résultat : ${call.outcomeLabel ?? call.outcome}` : "",
        call.recordingUrl ? `Enregistrement : ${call.recordingUrl}` : "",
        call.notes ? `\nNOTES\n${call.notes}` : "",
        call.summary ? `\nRÉSUMÉ\n${call.summary}` : "",
        `\nTRANSCRIPTION INTÉGRALE\n${call.transcript ?? ""}`,
      ].filter(Boolean).join("\n");
      const res = await drive.files.create({
        requestBody: { name: title, mimeType: DOC, parents: [parentId] },
        media: { mimeType: "text/plain", body },
        fields: "id",
        supportsAllDrives: true,
      });
      await prisma.call.update({ where: { id: call.id }, data: { driveFileId: res.data.id! } });
      results.archived += 1;
    } catch {
      results.errors += 1;
    }
  }
  if (!state.archiveFolderId) await writeState<ArchiveState>(STATE_ID, { ...state, archiveFolderId: rootId });
  return results;
}
