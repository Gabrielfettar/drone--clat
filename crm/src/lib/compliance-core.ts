/**
 * Règles de conformité (pures, testées) : état d'un document, couverture d'un dossier,
 * contrôle d'un chantier à la date du vol, alertes d'échéance.
 */
import { findKind, requiredKinds, type DocKind, type DocScope } from "@/lib/compliance-catalog";

export const WARN_DAYS = 30;
const DAY = 86_400_000;

export type DocLike = {
  id: string;
  kind: string;
  status: "PENDING" | "VALID" | "REJECTED" | "ARCHIVED";
  expiresAt: Date | null;
  alertStage?: number;
};

export type DocState = "valid" | "expiring" | "expired" | "pending" | "rejected" | "archived";

export const DOC_STATE_META: Record<DocState | "missing", { label: string; tone: string }> = {
  valid: { label: "À jour", tone: "bg-emerald-500/15 text-emerald-700 ring-1 ring-emerald-500/30" },
  expiring: { label: "Expire bientôt", tone: "bg-amber-500/15 text-amber-800 ring-1 ring-amber-500/30" },
  expired: { label: "Expiré", tone: "bg-rose-500/15 text-rose-700 ring-1 ring-rose-500/30" },
  pending: { label: "À vérifier", tone: "bg-sky-500/15 text-sky-700 ring-1 ring-sky-500/30" },
  rejected: { label: "Refusé", tone: "bg-rose-500/10 text-rose-700 ring-1 ring-rose-500/20" },
  archived: { label: "Archivé", tone: "bg-zinc-500/10 text-zinc-500 ring-1 ring-zinc-500/20" },
  missing: { label: "Manquant", tone: "bg-zinc-500/10 text-zinc-600 ring-1 ring-dashed ring-zinc-400/50" },
};

/** État d'un document à une date donnée (par défaut maintenant). */
export function docState(doc: Pick<DocLike, "status" | "expiresAt">, at: Date = new Date(), warnDays = WARN_DAYS): DocState {
  if (doc.status === "ARCHIVED") return "archived";
  if (doc.status === "REJECTED") return "rejected";
  if (doc.expiresAt && doc.expiresAt.getTime() < at.getTime()) return "expired";
  if (doc.status === "PENDING") return "pending";
  if (doc.expiresAt && doc.expiresAt.getTime() - at.getTime() <= warnDays * DAY) return "expiring";
  return "valid";
}

/** Le document compte comme présent (validé et non expiré à cette date). */
export const isUsable = (s: DocState) => s === "valid" || s === "expiring";

const RANK: Record<DocState, number> = { valid: 0, expiring: 1, pending: 2, expired: 3, rejected: 4, archived: 5 };

/** Meilleur document d'un type : celui qui est valable, sinon le plus récent à vérifier, etc. */
export function bestDoc<T extends DocLike>(docs: T[], at: Date = new Date()): { doc: T; state: DocState } | null {
  let best: { doc: T; state: DocState } | null = null;
  for (const doc of docs) {
    const state = docState(doc, at);
    if (state === "archived") continue;
    const better = !best || RANK[state] < RANK[best.state]
      || (RANK[state] === RANK[best.state] && (doc.expiresAt?.getTime() ?? Infinity) > (best.doc.expiresAt?.getTime() ?? Infinity));
    if (better) best = { doc, state };
  }
  return best;
}

export type CoverageRow<T extends DocLike = DocLike> = { kind: DocKind; state: DocState | "missing"; doc: T | null };

/** Dossier d'une cible : une ligne par type attendu, plus les autres documents déposés. */
export function coverage<T extends DocLike>(scope: DocScope, docs: T[], ctx: { isContractor?: boolean; at?: Date } = {}) {
  const at = ctx.at ?? new Date();
  const required = requiredKinds(scope, ctx);
  const rows: CoverageRow<T>[] = required.map((kind) => {
    const best = bestDoc(docs.filter((d) => d.kind === kind.id), at);
    return { kind, state: best?.state ?? "missing", doc: best?.doc ?? null };
  });
  const requiredIds = new Set(required.map((k) => k.id));
  const extra = docs.filter((d) => !requiredIds.has(d.kind) && d.status !== "ARCHIVED");
  const ok = rows.filter((r) => r.state === "valid" || r.state === "expiring").length;
  return {
    rows,
    extra,
    ok,
    total: rows.length,
    percent: rows.length ? Math.round((ok / rows.length) * 100) : 100,
    problems: rows.filter((r) => !(r.state === "valid" || r.state === "expiring")),
    expiring: rows.filter((r) => r.state === "expiring"),
  };
}

export type ReadinessIssue = { level: "block" | "warn"; who: string; label: string };

/**
 * Contrôle d'un chantier à la date prévue : documents bloquants de l'entreprise,
 * du pilote responsable et du drone, valables le jour du vol.
 */
export function interventionReadiness(input: {
  at: Date | null;
  company: DocLike[];
  pilot: { name: string; isContractor: boolean; docs: DocLike[] } | null;
  drone: { name: string; status: string; docs: DocLike[] } | null;
}): { ready: boolean; issues: ReadinessIssue[] } {
  const at = input.at ?? new Date();
  const issues: ReadinessIssue[] = [];
  const check = (scope: DocScope, who: string, docs: DocLike[], isContractor = false) => {
    for (const kind of requiredKinds(scope, { isContractor })) {
      const best = bestDoc(docs.filter((d) => d.kind === kind.id), at);
      const state = best?.state ?? "missing";
      if (isUsable(state as DocState)) continue;
      const why = state === "missing" ? "manquant" : state === "expired" ? "expiré à la date du chantier" : state === "pending" ? "pas encore vérifié" : "refusé";
      issues.push({ level: kind.blocking ? "block" : "warn", who, label: `${kind.label} : ${why}` });
    }
  };
  check("COMPANY", "Entreprise", input.company);
  if (input.pilot) check("PERSON", input.pilot.name, input.pilot.docs, input.pilot.isContractor);
  else issues.push({ level: "block", who: "Pilote", label: "Aucun pilote responsable" });
  if (input.drone) {
    check("DRONE", input.drone.name, input.drone.docs);
    if (input.drone.status !== "ACTIVE") issues.push({ level: "block", who: input.drone.name, label: "Drone hors service (révision, immobilisé ou retiré)" });
  } else issues.push({ level: "warn", who: "Drone", label: "Aucun drone choisi pour ce chantier" });
  issues.sort((a, b) => (a.level === b.level ? 0 : a.level === "block" ? -1 : 1));
  return { ready: !issues.some((i) => i.level === "block"), issues };
}

/**
 * Alerte d'échéance à envoyer pour un document : 1 = expire dans moins de 30 jours,
 * 2 = expiré. Renvoie null si l'alerte de ce niveau a déjà été envoyée.
 * Seuls les documents attendus ou ayant une échéance sont concernés.
 */
export function nextAlertStage(doc: DocLike, now: Date = new Date()): 1 | 2 | null {
  if (doc.status !== "VALID" || !doc.expiresAt) return null;
  const stage = doc.expiresAt.getTime() < now.getTime() ? 2 : doc.expiresAt.getTime() - now.getTime() <= WARN_DAYS * DAY ? 1 : 0;
  if (stage === 0) return null;
  return stage > (doc.alertStage ?? 0) ? (stage as 1 | 2) : null;
}

/** Échéance proposée d'après la durée habituelle du type (fin de mois non gérée : même jour). */
export function suggestedExpiry(kindId: string, issuedAt: Date | null): Date | null {
  const months = findKind(kindId)?.validityMonths;
  if (!months || !issuedAt) return null;
  const d = new Date(issuedAt);
  d.setMonth(d.getMonth() + months);
  return d;
}

/** Un document remplacé par un plus récent du même type et de la même cible doit être archivé. */
export function supersededBy<T extends DocLike & { createdAt: Date }>(docs: T[]): string[] {
  const byKind = new Map<string, T[]>();
  for (const d of docs) if (d.status === "VALID") byKind.set(d.kind, [...(byKind.get(d.kind) ?? []), d]);
  const out: string[] = [];
  for (const [kind, list] of byKind) {
    if (kind.endsWith(".other") || list.length < 2) continue;
    const sorted = [...list].sort((a, b) => (b.expiresAt?.getTime() ?? b.createdAt.getTime()) - (a.expiresAt?.getTime() ?? a.createdAt.getTime()));
    out.push(...sorted.slice(1).filter((d) => d.expiresAt && sorted[0].expiresAt && d.expiresAt < sorted[0].expiresAt).map((d) => d.id));
  }
  return out;
}
