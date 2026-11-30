/**
 * Chiffres de la page « Campagnes Meta » (pur, testé dans meta-report.test.ts).
 * Un prospect compte comme « contacté » dès qu'il n'est plus « Nouveau », « devis » dès qu'un devis
 * lui a été envoyé, « signé » dès qu'un devis est accepté (ou que la fiche est passée « Client »).
 * Le chiffre d'affaires signé = somme HT des devis acceptés.
 */

export type ReportLead = {
  adCampaign: string | null;
  adName: string | null;
  adPlatform: string | null;
  status: string;
  quotes: { status: string; totalHtCents: number }[];
};

export type Spend = { spendCents: number; impressions: number; clicks: number };

export type ReportRow = {
  key: string;
  leads: number;
  contacted: number;
  quoted: number;
  won: number;
  revenueCents: number;
  spend?: Spend;
  costPerLeadCents?: number | null;
  roas?: number | null;
};

const NO_CAMPAIGN = "Sans campagne identifiée";

export function leadStage(l: ReportLead) {
  const accepted = l.quotes.filter((q) => q.status === "ACCEPTED");
  const quoted = l.quotes.some((q) => ["SENT", "ACCEPTED", "DECLINED"].includes(q.status));
  return {
    contacted: l.status !== "NEW",
    quoted,
    won: accepted.length > 0 || l.status === "WON",
    revenueCents: accepted.reduce((s, q) => s + q.totalHtCents, 0),
  };
}

function finish(row: ReportRow): ReportRow {
  if (row.spend) {
    row.costPerLeadCents = row.leads ? Math.round(row.spend.spendCents / row.leads) : null;
    row.roas = row.spend.spendCents ? Math.round((row.revenueCents / row.spend.spendCents) * 100) / 100 : null;
  }
  return row;
}

/** Regroupe les prospects par campagne (ou par annonce), et joint les dépenses Meta si connues. */
export function groupLeads(leads: ReportLead[], by: "campaign" | "ad", spend: Map<string, Spend> = new Map()): ReportRow[] {
  const rows = new Map<string, ReportRow>();
  for (const l of leads) {
    const key = (by === "campaign" ? l.adCampaign : l.adName)?.trim() || NO_CAMPAIGN;
    const r = rows.get(key) ?? { key, leads: 0, contacted: 0, quoted: 0, won: 0, revenueCents: 0 };
    const s = leadStage(l);
    r.leads += 1;
    if (s.contacted) r.contacted += 1;
    if (s.quoted) r.quoted += 1;
    if (s.won) r.won += 1;
    r.revenueCents += s.revenueCents;
    rows.set(key, r);
  }
  // Campagnes qui ont dépensé sans encore rapporter de prospect : elles doivent apparaître aussi.
  for (const [key, sp] of spend) {
    if (!rows.has(key)) rows.set(key, { key, leads: 0, contacted: 0, quoted: 0, won: 0, revenueCents: 0 });
    rows.get(key)!.spend = sp;
  }
  return [...rows.values()].map(finish).sort((a, b) => b.leads - a.leads || (b.spend?.spendCents ?? 0) - (a.spend?.spendCents ?? 0) || a.key.localeCompare(b.key));
}

export function totals(rows: ReportRow[]): ReportRow {
  const t: ReportRow = { key: "Total", leads: 0, contacted: 0, quoted: 0, won: 0, revenueCents: 0 };
  let spend: Spend | undefined;
  for (const r of rows) {
    t.leads += r.leads; t.contacted += r.contacted; t.quoted += r.quoted; t.won += r.won; t.revenueCents += r.revenueCents;
    if (r.spend) spend = { spendCents: (spend?.spendCents ?? 0) + r.spend.spendCents, impressions: (spend?.impressions ?? 0) + r.spend.impressions, clicks: (spend?.clicks ?? 0) + r.spend.clicks };
  }
  if (spend) t.spend = spend;
  return finish(t);
}

export const pct = (part: number, whole: number) => (whole ? Math.round((part / whole) * 100) : null);

/** Lit la réponse « insights » de l'API Marketing (niveau campagne) : nom de campagne → dépenses. */
export function parseInsights(body: unknown): Map<string, Spend> {
  const out = new Map<string, Spend>();
  const data = (body as { data?: unknown[] })?.data;
  if (!Array.isArray(data)) return out;
  for (const row of data) {
    const r = row as Record<string, unknown>;
    const name = typeof r.campaign_name === "string" ? r.campaign_name.trim() : "";
    if (!name) continue;
    const prev = out.get(name) ?? { spendCents: 0, impressions: 0, clicks: 0 };
    prev.spendCents += Math.round((Number(r.spend) || 0) * 100);
    prev.impressions += Number(r.impressions) || 0;
    prev.clicks += Number(r.clicks) || 0;
    out.set(name, prev);
  }
  return out;
}
