/**
 * Comptes rendus de rendez-vous (Wispr Flow, notes tapées à la main) : découpage en données
 * structurées, sans IA. Fonctions pures, testées.
 *
 * Format Wispr Flow habituel : un paragraphe de résumé, puis des sections « ### Titre » avec
 * des puces « - … » (éventuellement indentées).
 */

export type MeetingSection = { title: string; items: string[] };

export type MeetingInsights = {
  summary: string;
  needs: string[];
  decisions: string[];
  objections: string[];
  nextSteps: string[];
  budget: string | null;
  timeline: string | null;
  decisionMaker: string | null;
  temperature: "CHAUD" | "TIEDE" | "FROID" | null;
  facts: { surfaceM2?: number; amountsEuros?: number[]; emails?: string[]; phones?: string[] };
  sections: MeetingSection[];
  source: "IA" | "LECTURE";
};

const NEXT_STEPS = /(prochaines?\s+[ée]tapes?|next\s+steps?|actions?|[àa]\s+faire|t[âa]ches?|to\s*-?\s*do|suivi|follow[\s-]?ups?|engagements?)/i;
const NEEDS = /(besoins?|attentes?|demandes?|contexte|projet|enjeux?|probl[èe]mes?|needs?|expectations?)/i;
const DECISIONS = /(d[ée]cisions?|accords?|valid[ée]s?|conclusions?|decided|agreements?)/i;
const OBJECTIONS = /(objections?|freins?|risques?|inqui[ée]tudes?|points?\s+de\s+vigilance|concerns?|blocages?|questions?\s+ouvertes?)/i;

const clean = (s: string) => s.replace(/\*\*|__|`/g, "").replace(/\s+/g, " ").trim();

/** Découpe un compte rendu en résumé + sections à puces. */
export function parseMeetingNotes(text: string): { summary: string; sections: MeetingSection[] } {
  const lines = (text ?? "").replace(/\r/g, "").split("\n");
  const summaryLines: string[] = [];
  const sections: MeetingSection[] = [];
  let current: MeetingSection | null = null;
  for (const raw of lines) {
    const line = raw.trimEnd();
    const heading = line.match(/^\s*#{1,6}\s+(.+)$/) ?? line.match(/^\s*\*\*([^*]{2,80})\*\*\s*:?\s*$/);
    if (heading) {
      current = { title: clean(heading[1]).replace(/:$/, ""), items: [] };
      sections.push(current);
      continue;
    }
    const bullet = line.match(/^\s*(?:[-*•]|\d+[.)]|\[[ xX]?\])\s+(.+)$/);
    if (bullet) {
      const item = clean(bullet[1].replace(/^\[[ xX]?\]\s*/, ""));
      if (!item) continue;
      if (!current) {
        current = { title: "Notes", items: [] };
        sections.push(current);
      }
      // Sous-puce : rattachée à la puce précédente pour garder le sens
      if (/^\s{2,}|^\t/.test(line) && current.items.length) current.items[current.items.length - 1] += ` (${item})`;
      else current.items.push(item);
      continue;
    }
    if (!line.trim()) continue;
    if (!current) summaryLines.push(clean(line));
    else current.items.push(clean(line));
  }
  return { summary: summaryLines.join(" ").slice(0, 2000), sections };
}

/** Chiffres utiles repérés dans le texte : surface, montants, e-mails, téléphones. */
export function extractFacts(text: string): MeetingInsights["facts"] {
  const t = text ?? "";
  const facts: MeetingInsights["facts"] = {};
  const surfaces = [...t.matchAll(/(\d{1,3}(?:[   .]\d{3})*|\d+)(?:[.,]\d+)?\s*(?:m²|m2|mètres? carrés?|metres? carres?)/gi)]
    .map((m) => Number(m[1].replace(/[   .]/g, "")))
    .filter((n) => n >= 5 && n <= 100_000);
  if (surfaces.length) facts.surfaceM2 = Math.max(...surfaces);
  const amounts = [...t.matchAll(/(\d{1,3}(?:[   .]\d{3})+|\d+)(?:[.,](\d{1,2}))?\s*(?:€|euros?\b|EUR\b)/gi)]
    .map((m) => Number(m[1].replace(/[   .]/g, "")) + (m[2] ? Number(`0.${m[2]}`) : 0))
    .filter((n) => n > 0);
  if (amounts.length) facts.amountsEuros = [...new Set(amounts)].slice(0, 10);
  const emails = [...new Set((t.match(/[a-z0-9._%+'-]+@[a-z0-9.-]+\.[a-z]{2,}/gi) ?? []).map((e) => e.toLowerCase()))];
  if (emails.length) facts.emails = emails.slice(0, 5);
  const phones = [...new Set((t.match(/(?:\+33\s?|0)[1-9](?:[\s.-]?\d{2}){4}/g) ?? []).map((p) => p.replace(/[\s.-]/g, "")))];
  if (phones.length) facts.phones = phones.slice(0, 5);
  return facts;
}

const pick = (sections: MeetingSection[], re: RegExp) => sections.filter((s) => re.test(s.title)).flatMap((s) => s.items);

/** Données structurées sans IA : sections classées par leur titre, chiffres repérés. */
export function insightsFromNotes(text: string): MeetingInsights {
  const { summary, sections } = parseMeetingNotes(text);
  const nextSteps = pick(sections, NEXT_STEPS);
  const budgetLine = sections.flatMap((s) => s.items).find((i) => /budget|€|euros?\b|prix|tarif/i.test(i)) ?? null;
  const timelineLine = sections.flatMap((s) => s.items).find((i) => /d[ée]lai|avant (le|la|fin)|d'ici|semaine|mois|printemps|été|automne|hiver|janvier|février|mars|avril|mai|juin|juillet|août|septembre|octobre|novembre|décembre/i.test(i)) ?? null;
  return {
    summary: summary || sections[0]?.items.slice(0, 2).join(" ") || "",
    needs: pick(sections, NEEDS),
    decisions: pick(sections, DECISIONS),
    objections: pick(sections, OBJECTIONS),
    nextSteps,
    budget: budgetLine,
    timeline: timelineLine,
    decisionMaker: null,
    temperature: null,
    facts: extractFacts(text),
    sections,
    source: "LECTURE",
  };
}

/** Lien de partage Wispr Flow (notes.wisprflow.ai/shared/…), sinon null. */
export function wisprShareLink(url: string | null | undefined) {
  const u = (url ?? "").trim();
  return /^https:\/\/notes\.wisprflow\.ai\/shared\/[\w-]+\/?$/.test(u) ? u : null;
}

export const TEMPERATURE_LABEL: Record<NonNullable<MeetingInsights["temperature"]>, string> = {
  CHAUD: "Chaud",
  TIEDE: "Tiède",
  FROID: "Froid",
};
