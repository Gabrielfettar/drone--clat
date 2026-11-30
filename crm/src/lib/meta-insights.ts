import { META_GRAPH_VERSION } from "@/lib/meta-leads";
import { parseInsights, type Spend } from "@/lib/meta-report";

/**
 * Dépenses publicitaires par campagne, lues dans l'API Marketing de Meta.
 * Facultatif : META_AD_ACCOUNT_ID (chiffres seuls, sans « act_ ») + META_ADS_TOKEN (jeton avec ads_read).
 * Sans eux, la page « Campagnes Meta » affiche les prospects et le chiffre signé, sans les dépenses.
 */

export const metaAdAccountId = () => (process.env.META_AD_ACCOUNT_ID ?? "").replace(/^act_/, "").trim() || null;

const cache = new Map<string, { at: number; value: { spend: Map<string, Spend>; error?: string } }>();
const TTL = 10 * 60_000;

export async function campaignSpend(sinceDays: number | null): Promise<{ spend: Map<string, Spend>; configured: boolean; error?: string }> {
  const account = metaAdAccountId(), token = process.env.META_ADS_TOKEN;
  if (!account || !token) return { spend: new Map(), configured: false };
  const key = String(sinceDays);
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL) return { ...hit.value, configured: true };

  const params = new URLSearchParams({ level: "campaign", fields: "campaign_name,spend,impressions,clicks", limit: "500" });
  if (sinceDays) {
    const until = new Date(), since = new Date(Date.now() - sinceDays * 86_400_000);
    const d = (x: Date) => x.toISOString().slice(0, 10);
    params.set("time_range", JSON.stringify({ since: d(since), until: d(until) }));
  } else {
    params.set("date_preset", "maximum");
  }
  let value: { spend: Map<string, Spend>; error?: string };
  try {
    const res = await fetch(`https://graph.facebook.com/${META_GRAPH_VERSION}/act_${account}/insights?${params}`, {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(12_000),
      cache: "no-store",
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok || (json as { error?: unknown }).error) {
      const msg = (json as { error?: { message?: string } }).error?.message ?? `HTTP ${res.status}`;
      value = { spend: new Map(), error: `Dépenses Meta indisponibles : ${msg.slice(0, 160)}` };
    } else {
      value = { spend: parseInsights(json) };
    }
  } catch (e) {
    value = { spend: new Map(), error: `Dépenses Meta indisponibles : ${e instanceof Error ? e.message : "erreur réseau"}` };
  }
  cache.set(key, { at: Date.now(), value });
  return { ...value, configured: true };
}
