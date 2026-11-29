import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { prisma } from "@/lib/db";
import { aiConfigured, aiFastModel, claudeJson } from "@/lib/ai";
import { guidanceBlock } from "@/lib/guidance";
import { findLinkedInForLead, linkedinSearchConfigured } from "@/lib/linkedin";
import type { Prisma, Role } from "@prisma/client";

export const maxDuration = 300;

const MSG_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["invite", "message1", "message2"],
  properties: {
    invite: { type: "string", description: "Note d’invitation LinkedIn, 300 caractères max, sans lien" },
    message1: { type: "string", description: "Premier message après acceptation, 4-6 phrases" },
    message2: { type: "string", description: "Relance quelques jours après, 2-3 phrases, proposer un échange" },
  },
} as const;

const SYSTEM = `Tu rédiges des messages de prospection LinkedIn pour Drone Éclat, entreprise de nettoyage de toitures, façades et bardages par drone basée à Compiègne (Oise).
Règles : vouvoiement, ton direct et humain (pas de jargon marketing, pas d'emphase), personnalise avec l'activité réelle de l'entreprise (syndic, bailleur, industriel, collectivité…).
Objectif du premier message : parler de l'entretien de leurs bâtiments (sécurité sans échafaudage, rapidité, rapport photo), proposer un diagnostic photo ou une visite.
N'invente ni prix, ni références, ni certification.
Pas de lien, pas de pièce jointe, pas de prix. Texte brut, retours à la ligne autorisés.`;

function csvCell(s: string) {
  return `"${s.replace(/"/g, '""').replace(/\r?\n/g, "\\n")}"`;
}

type Row = { url: string; firstName: string; lastName: string; jobTitle: string; company: string; city: string };

/** Fetches `count` Linked Helper-ready prospects matching the leads-page filters,
 *  enriching missing LinkedIn urls on the fly within the Google CSE daily quota. */
/** POST: same filters in the query string, long guidance in the JSON body. */
export async function POST(req: Request) {
  const { guidance } = (await req.json().catch(() => ({}))) as { guidance?: string };
  return exportCsv(req, typeof guidance === "string" ? guidance : undefined);
}

export async function GET(req: Request) {
  return exportCsv(req, new URL(req.url).searchParams.get("guidance") ?? undefined);
}

async function exportCsv(req: Request, guidanceInput?: string) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const role = session.user.role as Role;
  if (!can(role, "lead.read.all") && !can(role, "lead.read.assigned")) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const sp = new URL(req.url).searchParams;
  const count = Math.min(Math.max(Number(sp.get("count")) || 25, 1), 60);
  const guidance = guidanceInput?.trim() || undefined;
  const sector = sp.get("sector")?.trim();
  const nafSector = sp.get("nafSector")?.trim();
  const region = sp.get("region")?.trim();
  const status = sp.get("status")?.trim();
  const q = sp.get("q")?.trim();
  const civility = sp.get("civility")?.trim();

  const and: Prisma.LeadWhereInput[] = [
    { lastName: { not: "" } },
    { OR: [{ companyName: { not: null } }, { companyId: { not: null } }] },
  ];
  if (status && status !== "all") and.push({ status: status as never });
  else and.push({ status: { notIn: ["LOST", "INACTIVE", "WON"] } });
  if (region && region !== "all") and.push({ region });
  if (civility === "female") and.push({ OR: ["Mme", "Mme.", "Madame", "Mlle", "Mlle.", "Mademoiselle"].map((t) => ({ title: { equals: t, mode: "insensitive" as const } })) });
  if (civility === "male") and.push({ OR: ["M", "M.", "Mr", "Mr.", "Monsieur"].map((t) => ({ title: { equals: t, mode: "insensitive" as const } })) });
  if (q) {
    and.push({ OR: [
      { firstName: { contains: q, mode: "insensitive" } },
      { lastName: { contains: q, mode: "insensitive" } },
      { companyName: { contains: q, mode: "insensitive" } },
      { company: { name: { contains: q, mode: "insensitive" } } },
    ] });
  }
  if (sector && sector !== "all") {
    and.push({ OR: [
      { specialty: { contains: sector, mode: "insensitive" } },
      { industry: { contains: sector, mode: "insensitive" } },
      { company: { OR: [
        { sector: { contains: sector, mode: "insensitive" } },
        { industry: { contains: sector, mode: "insensitive" } },
      ] } },
    ] });
  }
  if (nafSector && nafSector !== "all") and.push({ company: { nafSector } });

  // Candidates: already-enriched first, then unchecked. Overshoot so failed lookups are backfilled.
  const candidates = await prisma.lead.findMany({
    where: { AND: and, ...(role === "SALES" ? { ownerId: session.user.id } : {}) },
    orderBy: [{ linkedinCheckedAt: "desc" }, { createdAt: "desc" }],
    take: count * 3,
    select: { id: true },
  });
  if (!candidates.length) return NextResponse.json({ error: "Aucun prospect sur ce filtre" }, { status: 404 });

  const ready: Row[] = [];
  let searched = 0, quotaHit = false;
  for (const c of candidates) {
    if (ready.length >= count) break;
    let lead = await prisma.lead.findUnique({
      where: { id: c.id },
      select: { id: true, firstName: true, lastName: true, jobTitle: true, companyName: true, city: true, linkedinUrl: true, linkedinCheckedAt: true, industry: true, company: { select: { name: true, industry: true } } },
    });
    if (!lead) continue;
    if (!lead.linkedinUrl && linkedinSearchConfigured()) {
      try {
        const r = await findLinkedInForLead(lead.id);
        searched += 1;
        if (r.blocked) { quotaHit = true; break; }
        if (r.url) lead = { ...lead, linkedinUrl: r.url };
      } catch { searched += 1; continue; }
    }
    if (!lead.linkedinUrl) continue;
    ready.push({
      url: lead.linkedinUrl,
      firstName: lead.firstName,
      lastName: lead.lastName,
      jobTitle: lead.jobTitle ?? "",
      company: lead.company?.name || lead.companyName || "",
      city: lead.city ?? "",
    });
  }
  if (!ready.length) {
    return NextResponse.json({ error: quotaHit ? "Quota Google du jour épuisé — réessaie demain." : "Aucun profil LinkedIn trouvé sur ce filtre pour le moment." }, { status: 404 });
  }

  // Draft the 3 messages per prospect (cheap model); degrade to a generic invite if AI is off.
  const drafted = aiConfigured();
  const rows = ["linkedin_url,first_name,last_name,job_title,company,city,invite_note,message_1,message_2"];
  for (const r of ready) {
    let invite = `Bonjour ${r.firstName}, je vois que vous êtes à la tête de ${r.company} — nous aidons des entreprises comme la vôtre à gagner du temps grâce à l'IA. Au plaisir d'échanger !`;
    let m1 = "", m2 = "";
    if (drafted) {
      try {
        const res = await claudeJson<{ invite: string; message1: string; message2: string }>({
          system: [{ type: "text", text: SYSTEM }],
          user: [{ type: "text", text: `Prospect : ${r.firstName} ${r.lastName}${r.jobTitle ? `, ${r.jobTitle}` : ""} — ${r.company}${r.city ? `, ${r.city}` : ""}.\nRédige la note d'invitation et les deux messages pour ce prospect.${guidanceBlock(guidance)}` }],
          schema: MSG_SCHEMA as unknown as Record<string, unknown>,
          maxTokens: 3000,
          model: aiFastModel(),
        });
        invite = res.data.invite.slice(0, 299);
        m1 = res.data.message1;
        m2 = res.data.message2;
      } catch { /* keep fallback */ }
    }
    rows.push([r.url, r.firstName, r.lastName, r.jobTitle, r.company, r.city, invite, m1, m2].map(csvCell).join(","));
  }
  const slug = (sector || nafSector || region || "prospects").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "prospects";
  return new NextResponse(rows.join("\n"), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="linkedin-${slug}-${ready.length}.csv"`,
      "X-Export-Found": String(ready.length),
      "X-Export-Searched": String(searched),
      "X-Export-Quota-Hit": quotaHit ? "1" : "0",
    },
  });
}
