import { prisma } from "@/lib/db";
import { readState, writeState } from "@/lib/integration-state";
import { logAudit } from "@/lib/audit";
import { applyToggle, ruleEnabled, type AutomationId } from "@/lib/automation-rules";

/**
 * Interrupteurs des automatisations (stockés dans IntegrationState « automations »)
 * et journal de leurs exécutions (AuditLog, action « automation.run »).
 * En cas d'erreur de lecture, une règle est considérée active : on ne perd pas de tâche.
 */

const STATE_ID = "automations";
type State = { disabled: string[] };
const CACHE_MS = 15_000;
let cache: { at: number; disabled: string[] } | null = null;

export async function disabledAutomations(): Promise<string[]> {
  if (cache && Date.now() - cache.at < CACHE_MS) return cache.disabled;
  try {
    const s = await readState<State>(STATE_ID, { disabled: [] });
    const disabled = Array.isArray(s.disabled) ? s.disabled.filter((x): x is string => typeof x === "string") : [];
    cache = { at: Date.now(), disabled };
    return disabled;
  } catch {
    return cache?.disabled ?? [];
  }
}

export async function isAutomationOn(id: AutomationId) {
  return ruleEnabled(await disabledAutomations(), id);
}

export async function setAutomation(id: string, enabled: boolean, actorId: string) {
  cache = null;
  const current = await disabledAutomations();
  const r = applyToggle(current, id, enabled);
  if (!r.ok) return r;
  await writeState<State>(STATE_ID, { disabled: r.disabled });
  cache = { at: Date.now(), disabled: r.disabled };
  await logAudit({ userId: actorId, action: enabled ? "automation.enable" : "automation.disable", entityType: "automation", entityId: id });
  return r;
}

/** Note une exécution (jamais bloquant). `href` : lien vers ce qui a été créé ou modifié. */
export async function recordAutomation(id: AutomationId, summary: string, href?: string | null) {
  try {
    await prisma.auditLog.create({ data: { action: "automation.run", entityType: "automation", entityId: id, metadata: { summary: summary.slice(0, 200), href: href ?? null } } });
  } catch {
    /* jamais bloquant */
  }
}
