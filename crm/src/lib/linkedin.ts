import { prisma } from "@/lib/db";
import { readState, writeState } from "@/lib/integration-state";

/**
 * Finds LinkedIn profiles with the Google Custom Search API (100 free queries/day).
 * A result is accepted only when the profile matches the person's name AND company —
 * a "not found" is worth more than a wrong profile.
 */

const STATE_ID = "linkedin-search";
const DAILY_LIMIT = 90; // keep margin under the 100 free queries

export const linkedinSearchConfigured = () => Boolean(process.env.GOOGLE_CSE_KEY && process.env.GOOGLE_CSE_CX);

type Quota = { date?: string; used?: number };
const today = () => new Date().toISOString().slice(0, 10);

async function quota() {
  const state = await readState<Quota>(STATE_ID, {});
  if (state.date !== today()) return { date: today(), used: 0 };
  return { date: state.date, used: state.used ?? 0 };
}

async function search(query: string) {
  const q = await quota();
  if ((q.used ?? 0) >= DAILY_LIMIT) return { blocked: "quota" as const, items: [] };
  const url = new URL("https://customsearch.googleapis.com/customsearch/v1");
  url.searchParams.set("key", process.env.GOOGLE_CSE_KEY!);
  url.searchParams.set("cx", process.env.GOOGLE_CSE_CX!);
  url.searchParams.set("q", query);
  url.searchParams.set("num", "5");
  url.searchParams.set("gl", "fr");
  url.searchParams.set("hl", "fr");
  const res = await fetch(url, { signal: AbortSignal.timeout(15_000) });
  if (!res.ok) {
    let reason = "";
    try { reason = ((await res.json()) as { error?: { message?: string } }).error?.message ?? ""; } catch { /* ignore */ }
    // Failed requests do not consume the daily budget (a misconfigured key must not burn the quota).
    throw new Error(`Recherche Google : ${res.status}${reason ? ` — ${reason}` : ""}`);
  }
  await writeState<Quota>(STATE_ID, { date: today(), used: (q.used ?? 0) + 1 });
  const json = (await res.json()) as { items?: { link: string; title: string; snippet: string }[] };
  return { items: json.items ?? [] };
}

const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
const tokens = (s: string) => norm(s).split(" ").filter((t) => t.length >= 2);

/** Company name reduced to its meaningful words (drops SAS, SARL, EI…). */
const companyWords = (s: string) => tokens(s).filter((t) => !["sas", "sarl", "sasu", "eurl", "sa", "sci", "scop", "ei", "eirl", "snc", "scea", "gmbh", "ltd", "llc", "holding", "groupe", "ets", "etablissements"].includes(t));

export function profileMatch(item: { link: string; title: string; snippet: string }, lead: { firstName: string; lastName: string }, company: string) {
  if (!/^https?:\/\/(www\.)?(fr\.)?linkedin\.com\/in\//.test(item.link)) return false;
  const hay = norm(`${item.title} ${item.snippet}`);
  const first = norm(lead.firstName);
  const last = norm(lead.lastName);
  // Name: last name required, first name or initial required
  const nameOk = last.length > 1 && hay.includes(last) && (first.length <= 1 || hay.includes(first.split(" ")[0]) || new RegExp(`\\b${first[0]}\\b`).test(hay));
  if (!nameOk) return false;
  // Company: at least one meaningful word, unless the person is a one-word company
  const cw = companyWords(company);
  return !cw.length || cw.some((w) => hay.includes(w));
}

/** Searches LinkedIn for one lead. Returns the profile url, or null when nothing matches. */
export async function findLinkedInForLead(leadId: string, opts?: { resetQuota?: boolean }) {
  if (!linkedinSearchConfigured()) throw new Error("Ajoute GOOGLE_CSE_KEY et GOOGLE_CSE_CX dans Railway (moteur de recherche programmable Google, 100 requêtes/jour gratuites).");
  if (opts?.resetQuota) await writeState<Quota>(STATE_ID, { date: today(), used: 0 });
  const lead = await prisma.lead.findUniqueOrThrow({
    where: { id: leadId },
    select: { id: true, firstName: true, lastName: true, companyName: true, city: true, jobTitle: true, company: { select: { name: true } } },
  });
  const company = lead.company?.name || lead.companyName || "";
  const fullName = `${lead.firstName} ${lead.lastName}`;
  const queries = [
    company ? `site:linkedin.com/in "${fullName}" "${company}"` : `site:linkedin.com/in "${fullName}"`,
    `${fullName} ${company || lead.city || ""} linkedin`,
  ];
  let found: string | null = null;
  for (const q of queries) {
    const res = await search(q.trim());
    if ("blocked" in res) return { url: null, blocked: true };
    const hit = res.items.find((i) => profileMatch(i, lead, company));
    if (hit) { found = hit.link.split("?")[0]; break; }
  }
  await prisma.lead.update({ where: { id: lead.id }, data: { linkedinUrl: found, linkedinCheckedAt: new Date() } });
  if (found) await prisma.activity.create({ data: { type: "SYSTEM", title: "Profil LinkedIn trouvé", description: found, leadId: lead.id } });
  return { url: found, blocked: false };
}

/** Enriches leads without a LinkedIn search yet, within the daily free quota. */
export async function enrichLinkedInBatch() {
  if (!linkedinSearchConfigured()) return { skipped: "Google Custom Search non configuré" };
  const q = await quota();
  const remaining = DAILY_LIMIT - (q.used ?? 0);
  if (remaining < 3) return { skipped: "Quota du jour épuisé" };
  const leads = await prisma.lead.findMany({
    where: {
      linkedinUrl: null,
      linkedinCheckedAt: null,
      lastName: { not: "" },
      OR: [{ companyName: { not: null } }, { companyId: { not: null } }],
      status: { notIn: ["LOST", "INACTIVE"] },
    },
    orderBy: [{ status: "asc" }, { createdAt: "desc" }],
    take: Math.min(20, Math.floor(remaining / 2)), // ~2 queries per lead max
    select: { id: true },
  });
  let found = 0;
  let done = 0;
  for (const l of leads) {
    if ((await quota()).used! >= DAILY_LIMIT) break;
    try {
      const r = await findLinkedInForLead(l.id);
      done += 1;
      if (r.url) found += 1;
      if (r.blocked) break;
    } catch { done += 1; }
  }
  return { searched: done, found };
}
