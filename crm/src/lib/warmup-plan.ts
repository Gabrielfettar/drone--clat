/**
 * Pure warm-up / sending-rate rules (usable on server and client).
 * All schedules are expressed in Paris time.
 */

const DAY_MS = 86_400_000;

/** Prospecting emails: weekdays only, office hours. */
export const CAMPAIGN_WINDOW = { startMin: 8 * 60 + 30, endMin: 18 * 60, businessDaysOnly: true };
/** Warm-up conversations: every day, slightly wider hours. */
export const WARMUP_WINDOW = { startMin: 8 * 60, endMin: 20 * 60, businessDaysOnly: false };

/** Cold emails per mailbox and per day once warm. Above this, add mailboxes/domains instead. */
export const RECOMMENDED_COLD_PER_MAILBOX = 40;

type Window = typeof CAMPAIGN_WINDOW | typeof WARMUP_WINDOW;
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const parisFormatter = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Paris", weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

export function parisClock(date = new Date()) {
  const parts = Object.fromEntries(parisFormatter.formatToParts(date).map((p) => [p.type, p.value]));
  return { weekday: WEEKDAYS.indexOf(parts.weekday), minutes: Number(parts.hour) * 60 + Number(parts.minute) };
}

const isWeekend = (weekday: number) => weekday === 0 || weekday === 6;

/** Share of today's sending window already elapsed (0 → 1), or -1 when sending is not allowed now. */
export function windowProgress(window: Window, date = new Date()) {
  const { weekday, minutes } = parisClock(date);
  if (window.businessDaysOnly && isWeekend(weekday)) return -1;
  if (minutes < window.startMin || minutes >= window.endMin) return -1;
  return (minutes - window.startMin) / (window.endMin - window.startMin);
}

/** Next moment (15-minute resolution) when the window is open. */
export function nextWindowStart(window: Window, from = new Date()) {
  let t = new Date(Math.ceil(from.getTime() / 900_000) * 900_000);
  for (let i = 0; i < 4 * 24 * 8 && windowProgress(window, t) < 0; i++) t = new Date(t.getTime() + 900_000);
  return t;
}

/** How many of `dailyLimit` may have been sent by now, so sending is spread over the day. */
export function pacedAllowance(dailyLimit: number, progress: number) {
  if (progress < 0 || dailyLimit <= 0) return 0;
  return Math.min(dailyLimit, Math.max(1, Math.ceil(dailyLimit * progress)));
}

export function campaignSendSlot(dailyLimit: number, from = new Date()): Date | null {
  if (!Number.isFinite(dailyLimit) || dailyLimit <= 0) return null;
  const interval = Math.max(60_000, Math.ceil((CAMPAIGN_WINDOW.endMin - CAMPAIGN_WINDOW.startMin) * 60_000 / dailyLimit));
  const next = new Date(from.getTime() + interval);
  return windowProgress(CAMPAIGN_WINDOW, next) < 0 ? nextWindowStart(CAMPAIGN_WINDOW, next) : next;
}

export function daysSince(start: Date | string | null | undefined, now = new Date()) {
  if (!start) return 0;
  return Math.max(0, Math.floor((now.getTime() - new Date(start).getTime()) / DAY_MS));
}

/**
 * Warm-up emails a mailbox sends per day. Grows by 2 per day and is capped by the
 * size of the network, so that partners never receive a suspicious volume from one sender.
 */
export function warmupDailyTarget(day: number, poolSize: number, weekend = false) {
  if (poolSize < 2) return 0;
  const cap = Math.min(40, (poolSize - 1) * 5);
  const target = Math.min(cap, 3 + 2 * day);
  return weekend ? Math.max(1, Math.round(target * 0.4)) : target;
}

export function warmupTargetNow(day: number, poolSize: number, date = new Date()) {
  return warmupDailyTarget(day, poolSize, isWeekend(parisClock(date).weekday));
}

export interface MailboxHealth {
  inbox: number;
  spam: number;
  missing: number;
  /** Share of warm-up emails that reached the inbox over the last 14 days, null when not enough data. */
  inboxRate: number | null;
}

export const MIN_HEALTH_SAMPLES = 10;

export function healthFromCounts(inbox: number, spam: number, missing: number): MailboxHealth {
  const total = inbox + spam + missing;
  return { inbox, spam, missing, inboxRate: total >= MIN_HEALTH_SAMPLES ? inbox / total : null };
}

export interface CampaignPlan {
  limit: number;
  phase: string;
  detail: string;
  startsOn?: Date;
  tone: "ok" | "warming" | "warning" | "blocked";
}

/** Prospecting emails allowed per day for a mailbox, based on warm-up age and measured deliverability. */
export function campaignPlan(
  account: { warmupMode: boolean; warmupStartedAt?: Date | string | null; createdAt: Date | string; dailyQuota: number },
  health?: MailboxHealth | null,
  now = new Date(),
): CampaignPlan {
  const target = account.dailyQuota;
  if (!account.warmupMode) {
    return { limit: target, phase: "Warm-up désactivé", detail: `Jusqu’à ${target} emails/jour sans montée progressive.`, tone: "warning" };
  }
  const start = new Date(account.warmupStartedAt ?? account.createdAt);
  const day = daysSince(start, now);
  const steps = [
    { until: 7, limit: 0, phase: "Semaine 1 — warm-up uniquement" },
    { until: 14, limit: 10, phase: "Semaine 2 — démarrage" },
    { until: 21, limit: 20, phase: "Semaine 3 — montée" },
    { until: 28, limit: 30, phase: "Semaine 4 — montée" },
  ];
  const step = steps.find((s) => day < s.until);
  let plan: CampaignPlan = step
    ? {
        limit: Math.min(step.limit, target),
        phase: step.phase,
        detail: step.limit === 0 ? "Aucun email de prospection : la boîte construit sa réputation." : `Jusqu’à ${Math.min(step.limit, target)} emails de prospection/jour.`,
        startsOn: step.limit === 0 ? new Date(start.getTime() + 7 * DAY_MS) : undefined,
        tone: "warming",
      }
    : { limit: target, phase: "Boîte chaude", detail: `Jusqu’à ${target} emails de prospection/jour.`, tone: "ok" };

  if (health?.inboxRate != null) {
    const pct = Math.round(health.inboxRate * 100);
    if (health.inboxRate < 0.7) {
      plan = { ...plan, limit: 0, tone: "blocked", detail: `Seulement ${pct} % des emails de warm-up arrivent en boîte de réception : prospection suspendue, le warm-up continue.` };
    } else if (health.inboxRate < 0.85) {
      plan = { ...plan, limit: Math.floor(plan.limit / 2), tone: "warning", detail: `${pct} % en boîte de réception : volume de prospection réduit de moitié.` };
    }
  }
  return plan;
}

/** Advice shown according to the size of the warm-up network. */
export function networkAdvice(mailboxes: number, domains: number) {
  if (mailboxes < 2) return { tone: "warning" as const, text: "Le warm-up entre boîtes démarre dès 2 boîtes connectées avec le warm-up activé. Objectif conseillé : 4 domaines × 2 à 3 boîtes." };
  if (mailboxes < 4) return { tone: "warning" as const, text: `Réseau réduit (${mailboxes} boîtes) : chaque boîte envoie au plus ${warmupDailyTarget(99, mailboxes)} emails de warm-up/jour. Ajoute des boîtes sur d’autres domaines pour un warm-up plus efficace.` };
  if (domains < 2) return { tone: "warning" as const, text: "Toutes les boîtes sont sur le même domaine : ajoute d’autres domaines pour répartir le risque." };
  return { tone: "ok" as const, text: `Réseau de ${mailboxes} boîtes sur ${domains} domaine(s) : les boîtes s’écrivent entre elles en priorité d’un domaine à l’autre.` };
}

export const domainOf = (email: string) => email.split("@")[1]?.toLowerCase() ?? "";
