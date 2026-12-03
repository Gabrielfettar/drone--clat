import crypto from "node:crypto";
import { prisma } from "@/lib/db";
import { readState, writeState } from "@/lib/integration-state";
import { getGoogleAuthForUser, hasGoogleScope, GOOGLE_SCOPES } from "@/lib/google";
import { aiConfigured, aiFastModel, claudeJson } from "@/lib/ai";
import { enrichCompanyFromPappers, pappersConfigured } from "@/lib/pappers";
import { advanceDealForLead, dealTitle } from "@/lib/deal-sync";
import { applyVisit, type VisitFields } from "@/lib/visit-ingest";
import { surfaceEstimate } from "@/lib/deal-value";
import { geocodeFr } from "@/lib/geo";
import { SERVICES } from "@/lib/business";
import { isAutomationOn, recordAutomation } from "@/lib/automations";
import { websiteSource, type MetaLeadFields } from "@/lib/meta-leads";
import type { ClientType } from "@prisma/client";
import { requestPlan, requestKind, type RequestFields } from "@/lib/site-requests";
import { sendBrochureEmail } from "@/lib/brochure-email";

/**
 * Demandes entrantes — chaque canal devient un prospect + une tâche HAUTE + une
 * entrée de chronologie, pour que rien n'entre dans le CRM en silence :
 *   - formulaire de devis du site : envoi direct (POST /api/inbound/devis) et/ou
 *     relecture du Google Sheet « Demandes de devis » toutes les 10 min
 *   - emails reçus sur une boîte connectée depuis une adresse inconnue
 */

const SHEET_ID = process.env.WEBSITE_LEADS_SHEET_ID || "";
const SHEET_TAB = process.env.WEBSITE_LEADS_SHEET_TAB || "Demandes";
/** Domaine de l'entreprise : ses propres adresses ne deviennent jamais des prospects. */
const OWN_DOMAIN = (process.env.COMPANY_EMAIL_DOMAIN || "").toLowerCase().replace(/^@/, "");
const SHEET_STATE = "website-leads-sheet";
const MAIL_STATE = "inbound-mail-leads";

const fingerprint = (s: string) => crypto.createHash("sha1").update(s).digest("hex");

function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], cell = "", inQ = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQ) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') inQ = false;
      else cell += c;
    } else if (c === '"') inQ = true;
    else if (c === ",") { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cell); cell = "";
      if (row.some((v) => v.trim())) rows.push(row);
      row = [];
    } else cell += c;
  }
  if (cell || row.length) { row.push(cell); if (row.some((v) => v.trim())) rows.push(row); }
  return rows;
}

async function defaultAssignee() {
  return (
    (await prisma.user.findFirst({ where: { role: "SUPER_ADMIN" }, select: { id: true } })) ??
    (await prisma.user.findFirst({ select: { id: true } }))
  );
}

/** Form phones arrive without the leading 0 ("612345678") or as "33762118190". */
function normalizePhone(raw: string | null | undefined) {
  const d = (raw ?? "").replace(/[^\d+]/g, "");
  if (!d) return null;
  if (/^\d{9}$/.test(d)) return `0${d}`;
  if (/^33\d{9}$/.test(d)) return `+${d}`;
  return d;
}

/** "MATHIEU marie-noëlle" → "Mathieu" / "Marie-Noëlle" (keeps particles readable). */
const properCase = (s: string) =>
  s.toLowerCase().replace(/(^|[\s\-'’])(\p{L})/gu, (_, sep: string, c: string) => sep + c.toUpperCase()).trim();

/** Name/company fields that are clearly not a person (local-part, role mailbox, placeholder). */
const looksFake = (s: string | null | undefined, email?: string | null) => {
  const v = (s ?? "").trim().toLowerCase();
  if (!v || v === "—" || v.length < 2) return true;
  if (email && v === email.split("@")[0].toLowerCase()) return true;
  return /^(contact|info|rh|hr|admin|bonjour|hello|direction|accueil|service|secretariat|compta|comptabilite|commercial)$/.test(v);
};

/** Extracts the contact's real identity — the signature at the end of the email first. */
async function extractContact(detail: string, from?: { name?: string | null; email?: string | null }) {
  if (!aiConfigured()) return null;
  try {
    const r = await claudeJson<{ firstName: string | null; lastName: string | null; phone: string | null; company: string | null; website: string | null; jobTitle: string | null }>({
      system: [{ type: "text", text: `Tu lis un email reçu par Drone Éclat (nettoyage de toitures et façades par drone) et tu identifies la personne qui l'a ÉCRIT.
Priorité : 1) la signature en fin d'email, 2) la formule « Je suis X, … », 3) le nom d'affichage de l'expéditeur.
- firstName / lastName : prénom et nom séparés, casse normale. Un nom écrit en MAJUSCULES est le nom de famille.
- phone : numéro du signataire tel qu'écrit, null si absent.
- company : l'organisation du signataire (syndic, entreprise, mairie…), null pour un particulier ou une adresse webmail sans signature d'entreprise. Jamais Drone Éclat.
- website : site du signataire, null si absent.
- jobTitle : fonction du signataire, null si absente.
Ignore les citations d'emails précédents et les mentions légales. N'invente rien. JSON strict.` }],
      user: [{ type: "text", text: `Expéditeur : ${from?.name ?? "—"} <${from?.email ?? "—"}>\n\n${detail.slice(0, 6000)}` }],
      schema: { type: "object", additionalProperties: false, required: ["firstName", "lastName", "phone", "company", "website", "jobTitle"], properties: { firstName: { type: ["string", "null"] }, lastName: { type: ["string", "null"] }, phone: { type: ["string", "null"] }, company: { type: ["string", "null"] }, website: { type: ["string", "null"] }, jobTitle: { type: ["string", "null"] } } } as unknown as Record<string, unknown>,
      maxTokens: 800,
      model: aiFastModel(),
    });
    return r.data;
  } catch { return null; }
}

type Need = { services: string[]; surfaceM2: number | null; building: string | null; address: string | null; postalCode: string | null; city: string | null; clientType: ClientType | null };

const CLIENT_TYPES: ClientType[] = ["PARTICULIER", "ENTREPRISE", "SYNDIC_COPRO", "BAILLEUR", "COLLECTIVITE", "AGRICOLE", "PATRIMOINE", "PARTENAIRE", "AUTRE"];

/** Extrait le besoin concret d'un message libre (prestations, surface, adresse du bien). */
async function extractNeed(detail: string): Promise<Need | null> {
  if (!aiConfigured()) return null;
  try {
    const r = await claudeJson<Need>({
      system: [{ type: "text", text: `Tu analyses une demande reçue par Drone Éclat (nettoyage par drone). Extrais :
- services : prestations demandées, parmi exactement : ${SERVICES.join(" | ")} (liste vide si rien de clair) ;
- surfaceM2 : surface à traiter en m² si indiquée (null sinon, ne devine jamais) ;
- building : type de bâtiment (« Maison individuelle », « Immeuble », « Bâtiment professionnel », « Bâtiment agricole », « Monument / bâtiment patrimonial », « Autre ») ou null ;
- address, postalCode, city : adresse du bien à traiter si indiquée, sinon null ;
- clientType : ${CLIENT_TYPES.join(" | ")} (null si impossible à dire).
JSON strict.` }],
      user: [{ type: "text", text: detail.slice(0, 6000) }],
      schema: { type: "object", additionalProperties: false, required: ["services", "surfaceM2", "building", "address", "postalCode", "city", "clientType"], properties: { services: { type: "array", items: { type: "string", enum: [...SERVICES] } }, surfaceM2: { type: ["number", "null"] }, building: { type: ["string", "null"] }, address: { type: ["string", "null"] }, postalCode: { type: ["string", "null"] }, city: { type: ["string", "null"] }, clientType: { type: ["string", "null"], enum: [...CLIENT_TYPES, null] } } } as unknown as Record<string, unknown>,
      maxTokens: 600,
      model: aiFastModel(),
    });
    return r.data;
  } catch { return null; }
}

/** Type de client déduit du bâtiment déclaré sur le site. */
export function clientTypeFromBuilding(building?: string | null, declared?: string | null): ClientType {
  const b = (building ?? "").toLowerCase();
  if (b.includes("agricole")) return "AGRICOLE";
  if (b.includes("monument") || b.includes("patrimo")) return "PATRIMOINE";
  if (b.includes("immeuble")) return "SYNDIC_COPRO";
  if (b.includes("professionnel")) return "ENTREPRISE";
  if ((declared ?? "").toLowerCase().startsWith("pro")) return "ENTREPRISE";
  return "PARTICULIER";
}

/**
 * Après l'arrivée d'une demande : entreprise (+ Pappers si pro), besoin, géocodage
 * et distance depuis la base, puis une opportunité « Demande reçue » valorisée si
 * les tarifs au m² sont réglés.
 */
async function enrichInboundLead(leadId: string, data: { companyName?: string | null; siret?: string | null; detail: string; ownerId: string | null; structured: boolean }) {
  const hints: string[] = [];
  const siren = data.siret?.replace(/\D/g, "").slice(0, 9) || "";
  if (siren) await prisma.lead.update({ where: { id: leadId }, data: { siren, siret: data.siret!.replace(/\D/g, "") } }).catch(() => {});

  if (data.companyName) {
    const company =
      (await prisma.company.findFirst({ where: { name: { equals: data.companyName, mode: "insensitive" } }, select: { id: true } })) ??
      (await prisma.company.create({ data: { name: data.companyName, ownerId: data.ownerId }, select: { id: true } }));
    await prisma.lead.update({ where: { id: leadId }, data: { companyId: company.id } }).catch(() => {});
    if (pappersConfigured()) {
      const p = await enrichCompanyFromPappers(company.id).catch(() => null);
      if (p) hints.push(`Pappers : ${[p.libelle_code_naf, p.effectif ? `effectif ${p.effectif}` : null].filter(Boolean).join(", ")}`);
    }
  }

  // Les champs structurés du formulaire priment ; Claude ne complète que les messages libres.
  if (!data.structured) {
    const need = await extractNeed(data.detail);
    if (need) {
      const current = await prisma.lead.findUnique({ where: { id: leadId }, select: { services: true, surfaceM2: true, building: true, streetAddress: true, postalCode: true, city: true, clientType: true } });
      await prisma.lead.update({
        where: { id: leadId },
        data: {
          ...(need.services.length && !current?.services.length ? { services: need.services } : {}),
          ...(need.surfaceM2 && !current?.surfaceM2 ? { surfaceM2: Math.round(need.surfaceM2) } : {}),
          ...(need.building && !current?.building ? { building: need.building } : {}),
          ...(need.address && !current?.streetAddress ? { streetAddress: need.address } : {}),
          ...(need.postalCode && !current?.postalCode ? { postalCode: need.postalCode } : {}),
          ...(need.city && !current?.city ? { city: need.city } : {}),
          ...(need.clientType && current?.clientType === "PARTICULIER" ? { clientType: need.clientType } : {}),
        },
      });
      if (need.services.length || need.surfaceM2) hints.push(`Besoin détecté : ${need.services.join(", ") || "à préciser"}${need.surfaceM2 ? ` — ${need.surfaceM2} m²` : ""}`);
    }
  }

  const lead = await prisma.lead.findUniqueOrThrow({ where: { id: leadId } });
  const geo = await geocodeFr({ address: lead.streetAddress, postalCode: lead.postalCode, city: lead.city });
  if (geo) {
    await prisma.lead.update({ where: { id: leadId }, data: { latitude: geo.lat, longitude: geo.lng, distanceKm: geo.distanceKm, city: lead.city ?? geo.city, postalCode: lead.postalCode ?? geo.postalCode, region: lead.region ?? geo.region } });
    hints.push(`Distance depuis la base : ≈ ${geo.distanceKm} km${geo.distanceKm > 200 ? " (hors zone habituelle des 200 km)" : ""}`);
  }
  const est = surfaceEstimate(lead);
  hints.push(est.priced ? `Valeur estimée : ${est.value.toLocaleString("fr-FR")} € HT (${est.label})` : `Valeur : ${est.label}`);
  const title = dealTitle(lead);
  await advanceDealForLead(leadId, "DISCOVERY", data.ownerId, { title, value: est.value });
  return { hints, title };
}

/** Données d'une demande, quel que soit le canal. */
export type InboundLeadInput = {
  firstName: string; lastName: string; email?: string | null; phone?: string | null;
  companyName?: string | null; siret?: string | null; website?: string | null; fromName?: string | null; ambiguousName?: boolean;
  // bien à traiter (formulaire du site)
  quoteRef?: string | null; clientType?: ClientType; building?: string | null; services?: string[]; surfaceM2?: number | null;
  material?: string | null; height?: string | null; condition?: string | null; access?: string | null; photosUrl?: string | null;
  address?: string | null; postalCode?: string | null; city?: string | null; priority?: "Haute" | "Normale" | null;
  source: "WEBSITE" | "INBOUND" | "DIALER" | "PHONE_INBOUND" | "META_ADS" | "GOOGLE";
  tag: string; detail: string; ownerId: string | null;
  /** Publicité d'origine, si connue. */
  ad?: { campaign?: string; set?: string; name?: string; platform?: string };
  /** Demande courte du site (brochure, rappel, rendez-vous, message) : tâche et titre propres. */
  request?: { task: { title: string; priority: "LOW" | "MEDIUM" | "HIGH" | "URGENT"; dueAt: Date; nextStep: string }; activity: string };
};

/** Crée le prospect, la tâche et l'entrée de chronologie pour une demande entrante. */
export async function createInboundLead(data: InboundLeadInput) {
  let jobTitle: string | null = null;
  // Emails : la signature fait foi (l'en-tête est souvent « contact » ou la partie locale de l'adresse).
  if (data.source === "INBOUND" || data.ambiguousName || looksFake(data.firstName, data.email)) {
    const c = await extractContact(data.detail, { name: data.fromName, email: data.email });
    if (c) {
      if (c.firstName && c.lastName) { data.firstName = c.firstName; data.lastName = c.lastName; }
      else {
        if (c.firstName && looksFake(data.firstName, data.email)) data.firstName = c.firstName;
        if (c.lastName && looksFake(data.lastName)) data.lastName = c.lastName;
      }
      if (c.phone && !data.phone) data.phone = c.phone;
      if (c.company && !data.companyName) data.companyName = c.company;
      if (c.website && !data.website) data.website = c.website;
      jobTitle = c.jobTitle;
    }
  }
  data.firstName = looksFake(data.firstName, data.email) && data.email ? properCase(data.email.split("@")[0].replace(/[._-]+/g, " ")) : properCase(data.firstName);
  data.lastName = data.lastName === "—" ? "—" : properCase(data.lastName);
  const structured = Boolean(data.services?.length || data.surfaceM2 || data.building);
  const lead = await prisma.lead.create({
    data: {
      firstName: data.firstName || "—",
      lastName: data.lastName || "—",
      email: data.email || null,
      phone: normalizePhone(data.phone),
      companyName: data.companyName || null,
      website: data.website || null,
      jobTitle,
      clientType: data.clientType ?? (data.companyName ? "ENTREPRISE" : "PARTICULIER"),
      quoteRef: data.quoteRef || null,
      building: data.building || null,
      services: data.services ?? [],
      surfaceM2: data.surfaceM2 ? Math.round(data.surfaceM2) : null,
      material: data.material || null,
      height: data.height || null,
      condition: data.condition || null,
      access: data.access || null,
      photosUrl: data.photosUrl || null,
      streetAddress: data.address || null,
      postalCode: data.postalCode || null,
      city: data.city || null,
      source: data.source,
      score: data.priority === "Haute" ? 75 : 50,
      tags: [data.tag],
      ownerId: data.ownerId,
      adCampaign: data.ad?.campaign?.slice(0, 200) || null,
      adSet: data.ad?.set?.slice(0, 200) || null,
      adName: data.ad?.name?.slice(0, 200) || null,
      adPlatform: data.ad?.platform?.slice(0, 40) || null,
    },
    select: { id: true },
  });
  const who = `${data.firstName} ${data.lastName}`.replace(/ —$/, "").trim() || data.email || "Contact";
  const channel = { WEBSITE: "formulaire du site", INBOUND: "email entrant", DIALER: "dialer", PHONE_INBOUND: "appel entrant", META_ADS: data.tag === "formulaire-meta" ? "formulaire Meta" : "site, via une publicité Meta", GOOGLE: "site, via Google Ads" }[data.source];

  const { hints } = await enrichInboundLead(lead.id, { companyName: data.companyName, siret: data.siret, detail: data.detail, ownerId: data.ownerId, structured }).catch(async (e) => {
    console.error("[lead-ingest] enrich failed:", e);
    await advanceDealForLead(lead.id, "DISCOVERY", data.ownerId);
    return { hints: [] as string[], title: "" };
  });
  const nextStep = data.photosUrl
    ? "Prochaine étape : regarder les photos, appeler le client sous 24 h et proposer un devis ou une visite."
    : "Prochaine étape : appeler le client sous 24 h, demander des photos (ou caler une visite) et chiffrer le devis.";

  if (data.request) {
    // Appel à l'action du site : la tâche porte la promesse faite au visiteur (rappel sous 15 min…), toujours créée.
    await prisma.task.create({
      data: {
        title: data.request.task.title, description: `${data.detail}${hints.length ? `\n\n${hints.join("\n")}` : ""}\n\n${data.request.task.nextStep}\nFiche : /leads/${lead.id}`,
        priority: data.request.task.priority, dueAt: data.request.task.dueAt, leadId: lead.id, ownerId: data.ownerId,
      },
    });
  } else if (await isAutomationOn("lead.inbound_task")) {
    await prisma.task.create({
      data: {
        title: `Rappeler et chiffrer — ${who}${data.city ? ` (${data.city})` : ""}`,
        description: `${data.detail}${hints.length ? `\n\n${hints.join("\n")}` : ""}\n\n${nextStep}\nFiche : /leads/${lead.id}`,
        priority: data.priority === "Haute" ? "URGENT" : "HIGH",
        dueAt: new Date(Date.now() + 24 * 3600_000),
        leadId: lead.id,
        ownerId: data.ownerId,
      },
    });
    await recordAutomation("lead.inbound_task", `Rappeler et chiffrer — ${who}`, `/leads/${lead.id}`);
  }
  await prisma.activity.create({
    data: {
      type: "SYSTEM",
      title: data.request ? `${data.request.activity} — ${who} (${channel})` : `Nouvelle demande — ${who} (${channel})`,
      description: [data.detail.slice(0, 400), ...hints].join("\n").slice(0, 600),
      leadId: lead.id,
      metadata: { inbound: true, channel: data.source.toLowerCase(), quoteRef: data.quoteRef ?? null },
    },
  });
  return lead.id;
}

/**
 * Rattrapage : les opportunités ouvertes à 0 € sont revalorisées dès que la surface et
 * les tarifs au m² sont connus. Borné par cycle.
 */
export async function revalueOpenDeals(limit = 15) {
  const deals = await prisma.deal.findMany({
    where: { value: 0, stage: { notIn: ["WON", "LOST"] }, leadId: { not: null } },
    orderBy: { createdAt: "desc" },
    take: limit,
    select: { id: true, lead: { select: { id: true, services: true, surfaceM2: true } } },
  });
  let revalued = 0;
  for (const d of deals) {
    const est = surfaceEstimate(d.lead!);
    if (!est.priced) continue;
    await prisma.deal.update({ where: { id: d.id }, data: { value: est.value, surfaceM2: d.lead!.surfaceM2, services: d.lead!.services } });
    await prisma.activity.create({ data: { type: "SYSTEM", title: `Opportunité valorisée : ${est.value.toLocaleString("fr-FR")} € HT`, description: est.label, leadId: d.lead!.id, dealId: d.id } });
    revalued += 1;
  }
  return { checked: deals.length, revalued };
}

/** Une demande telle qu'envoyée par le site (même format que pour le Google Sheet). */
export type WebsiteLead = RequestFields & {
  firstName?: string; lastName?: string;
  ref?: string; receivedAt?: string; priority?: "Haute" | "Normale"; name?: string; phone?: string; email?: string;
  postalCode?: string; city?: string; address?: string; clientType?: string; building?: string; service?: string;
  surface?: number | string; material?: string; height?: string; condition?: string; access?: string; message?: string;
  photosUrl?: string; notes?: string[] | string; source?: string;
  /** Origine de la visite, calculée par le site (ex. « Google Ads », « Recherche (google.fr) »). */
  acquisition?: string; utmSource?: string; utmMedium?: string; utmCampaign?: string; utmTerm?: string; utmContent?: string; landing?: string;
  /** Formulaires Meta : ensemble de publicités et plateforme (Facebook / Instagram). */
  adSet?: string; adPlatform?: string;
} & VisitFields;

/** Sépare « MATHIEU Marie-Noëlle » / « Sarah Catteau » en prénom et nom. */
function splitName(raw: string, email?: string | null) {
  const parts = raw.trim().split(/\s+/).filter(Boolean);
  const isCaps = (t: string) => t.length > 1 && t === t.toUpperCase() && /\p{L}/u.test(t);
  const capsIdx = parts.length > 1 ? parts.findIndex(isCaps) : -1;
  let first = "", last = "";
  if (capsIdx >= 0 && !parts.every(isCaps)) { last = parts.filter(isCaps).join(" "); first = parts.filter((t) => !isCaps(t)).join(" "); }
  else { first = parts[0] ?? ""; last = parts.slice(1).join(" "); }
  if (!first && !last && email) first = email.split("@")[0];
  return { first, last: last || "—", ambiguous: parts.length > 1 && capsIdx < 0 };
}

/**
 * Enregistre une demande de devis du site. Idempotent sur la référence (DE-…) puis sur
 * l'email / le téléphone : une demande déjà connue est rattachée à la fiche existante.
 */
export async function ingestWebsiteLead(w: WebsiteLead, opts: { origin?: "site" | "meta-form"; intro?: string } = {}) {
  const metaForm = opts.origin === "meta-form";
  const source = metaForm ? ("META_ADS" as const) : websiteSource(w);
  const email = (w.email ?? "").trim().toLowerCase() || null;
  const phone = normalizePhone(w.phone);
  if (w.ref && (await prisma.lead.findUnique({ where: { quoteRef: w.ref }, select: { id: true } }))) return { duplicate: true as const };
  const existing = await prisma.lead.findFirst({ where: { OR: [...(email ? [{ email }] : []), ...(phone ? [{ phone }] : [])] }, select: { id: true, ownerId: true } });
  // Brochure : envoyée tout de suite depuis la boîte mail du CRM, avant l'enrichissement (le visiteur attend la réponse).
  let brochure: { sent: boolean } | undefined;
  if (!metaForm && requestKind(w.kind) === "brochure" && email) {
    const r = await sendBrochureEmail(email, w.firstName || undefined, existing?.ownerId ?? (await defaultAssignee())?.id ?? null).catch((e) => ({ sent: false, error: (e as Error).message }));
    brochure = { sent: r.sent };
    Object.assign(w, { brochureSent: r.sent ? "oui" : "non", brochureFrom: "from" in r ? r.from : undefined, brochureError: "error" in r ? r.error : undefined });
    if (!r.sent) console.error("[lead-ingest] brochure non envoyée:", "error" in r ? r.error : "");
  }
  const notes = Array.isArray(w.notes) ? w.notes.join("\n") : (w.notes ?? "");
  const surface = Number(String(w.surface ?? "").replace(/[^\d]/g, "")) || null;
  const plan = metaForm ? null : requestPlan(w);
  const detail = [
    opts.intro ?? plan?.intro ?? `Demande de devis reçue via le site${w.ref ? ` (réf. ${w.ref})` : ""}${w.receivedAt ? `, le ${new Date(w.receivedAt).toLocaleString("fr-FR", { timeZone: "Europe/Paris" })}` : ""}.`,
    [w.service, w.building].filter(Boolean).join(" · "),
    [surface && `${surface} m²`, w.material, w.height, w.condition, w.access].filter(Boolean).join(" · "),
    [w.address, w.postalCode, w.city].filter(Boolean).join(" "),
    w.message && `Message : ${w.message}`,
    w.photosUrl && `Photos : ${w.photosUrl}`,
    notes && `Diagnostic automatique du site :\n${notes}`,
    w.source && `Page d'origine : ${w.source}`,
    w.acquisition && `Source d'acquisition : ${[w.acquisition, w.utmCampaign && `campagne « ${w.utmCampaign} »`, w.utmContent && `annonce « ${w.utmContent} »`, w.utmTerm && `mot-clé « ${w.utmTerm} »`, w.landing && `page d'entrée ${w.landing}`].filter(Boolean).join(", ")}`,
  ].filter(Boolean).join("\n");

  if (existing) {
    // Client déjà connu : nouvelle demande = nouvelle tâche + opportunité, sans doublon de fiche.
    await prisma.lead.update({ where: { id: existing.id }, data: { quoteRef: w.ref || undefined, photosUrl: w.photosUrl || undefined, ...(w.service ? { services: { push: w.service } } : {}) } }).catch(() => {});
    const knownWho = [w.firstName, w.lastName].filter(Boolean).join(" ") || w.name || email || phone || "client connu";
    await prisma.task.create({ data: plan
      ? { title: plan.task.title(`${knownWho} (client connu)`), description: `${detail}\n\n${plan.task.nextStep}`, priority: plan.task.priority, dueAt: plan.task.dueAt, leadId: existing.id, ownerId: existing.ownerId }
      : { title: `Nouvelle demande de devis (client connu)${w.city ? ` — ${w.city}` : ""}`, description: detail, priority: "HIGH", dueAt: new Date(), leadId: existing.id, ownerId: existing.ownerId } });
    await prisma.activity.create({ data: { type: "SYSTEM", title: metaForm ? "Nouvelle demande via un formulaire Meta (client connu)" : plan ? `${plan.activity} via le site (client connu)` : "Nouvelle demande via le site (client connu)", description: detail.slice(0, 600), leadId: existing.id, ...(plan ? { metadata: { inbound: true, channel: "website", kind: plan.kind } } : {}) } });
    await advanceDealForLead(existing.id, "DISCOVERY", existing.ownerId);
    if (!metaForm) await applyVisit(existing.id, w, { ref: w.ref });
    return { leadId: existing.id, created: false as const, brochureSent: brochure?.sent };
  }

  const split = splitName(w.name ?? "", email);
  // Les appels à l'action du site envoient prénom et nom séparés : ils font foi.
  const { first, last, ambiguous } = w.firstName ? { first: w.firstName, last: w.lastName || "—", ambiguous: false } : split;
  const assignee = await defaultAssignee();
  const leadId = await createInboundLead({
    firstName: first, lastName: last, email, phone, ambiguousName: ambiguous && Boolean(w.message),
    quoteRef: w.ref || null, clientType: clientTypeFromBuilding(w.building, w.clientType), building: w.building || null,
    services: w.service ? [w.service] : [], surfaceM2: surface, material: w.material || null, height: w.height || null,
    condition: w.condition || null, access: w.access || null, photosUrl: w.photosUrl || null,
    address: w.address || null, postalCode: w.postalCode || null, city: w.city || null, priority: w.priority ?? null,
    ad: { campaign: w.utmCampaign, set: w.adSet, name: w.utmContent, platform: w.adPlatform ?? (source === "WEBSITE" ? undefined : "Site web") },
    source, tag: metaForm ? "formulaire-meta" : plan ? plan.tag : source === "META_ADS" ? "pub-meta" : "devis-site", detail, ownerId: assignee?.id ?? null,
    request: plan ? { task: { ...plan.task, title: plan.task.title([first, last === "—" ? "" : last].filter(Boolean).join(" ") || email || "Contact") }, activity: plan.activity } : undefined,
  });
  if (!metaForm) await applyVisit(leadId, w, { ref: w.ref });
  return { leadId, created: true as const, brochureSent: brochure?.sent };
}

/** Prospect d'un formulaire instantané Meta (Facebook / Instagram) → même parcours qu'une demande du site. */
export async function ingestMetaLead(leadgenId: string, f: MetaLeadFields) {
  const ref = `META-${leadgenId}`;
  const where = [f.platform ?? "Facebook / Instagram", f.organic ? "hors publicité" : null].filter(Boolean).join(", ");
  const pub = [f.campaign && `campagne « ${f.campaign} »`, f.adset && `ensemble « ${f.adset} »`, f.ad && `annonce « ${f.ad} »`].filter(Boolean).join(", ");
  const w: WebsiteLead = {
    ref, receivedAt: f.createdAt, name: f.company && !f.name ? f.company : f.name, email: f.email, phone: f.phone,
    city: f.city, postalCode: f.postalCode, address: f.address, service: f.service, building: f.building,
    surface: f.surface, clientType: f.company ? "Professionnel" : undefined, priority: "Haute",
    message: f.answers.length ? f.answers.join("\n") : undefined,
    acquisition: "Meta Ads", utmCampaign: f.campaign, utmContent: f.ad, adSet: f.adset, adPlatform: f.platform,
  };
  const intro = `Demande reçue par un formulaire instantané Meta (${where})${pub ? ` : ${pub}` : ""}${f.createdAt ? `, le ${new Date(f.createdAt).toLocaleString("fr-FR", { timeZone: "Europe/Paris" })}` : ""}.`;
  return ingestWebsiteLead(w, { origin: "meta-form", intro: f.company ? `${intro}\nEntreprise : ${f.company}` : intro });
}

/** Colonnes du Google Sheet « Demandes » (voir integrations/google-sheets/Code.gs du site). */
const SHEET_COLUMNS: Record<string, keyof WebsiteLead> = {
  "reçu le": "receivedAt", "référence": "ref", "priorité": "priority", "nom": "name", "téléphone": "phone", "e-mail": "email",
  "code postal": "postalCode", "commune": "city", "adresse": "address", "type de client": "clientType", "bâtiment": "building",
  "intervention": "service", "surface (m²)": "surface", "matériau": "material", "hauteur": "height", "état": "condition",
  "accès": "access", "message": "message", "photos": "photosUrl", "diagnostic auto": "notes", "page d'origine": "source",
};

/** Relit le Google Sheet des demandes du site (filet de sécurité si l'envoi direct a échoué). */
export async function ingestWebsiteLeads() {
  if (!SHEET_ID) return { skipped: "WEBSITE_LEADS_SHEET_ID non défini" };
  const users = await prisma.user.findMany({ where: { googleRefreshToken: { not: null } }, select: { id: true, googleScopes: true } });
  const user = users.find((u) => hasGoogleScope(u.googleScopes, GOOGLE_SCOPES.drive));
  if (!user) return { skipped: "Connecte Google (accès Drive) pour lire le Google Sheet des demandes" };
  const auth = await getGoogleAuthForUser(user.id);
  if (!auth) return { skipped: "Pas de jeton Google" };

  const url = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:csv&sheet=${encodeURIComponent(SHEET_TAB)}`;
  const res = await auth.request<string>({ url, responseType: "text" });
  const text = String(res.data ?? "");
  if (res.status !== 200 || /^\s*<(html|!doctype)/i.test(text)) {
    return { error: `Lecture du Google Sheet refusée (HTTP ${res.status}) : reconnecte Google dans Réglages et partage le fichier à ce compte` };
  }
  const rows = parseCsv(text);
  if (rows.length < 2) return { scanned: 0, created: 0 };
  const header = rows[0].map((h) => h.trim().toLowerCase());
  const state = await readState<{ seen?: string[] }>(SHEET_STATE, {});
  const seen = new Set(state.seen ?? []);
  let created = 0;
  for (const r of rows.slice(1)) {
    const w: WebsiteLead = {};
    header.forEach((h, i) => { const key = SHEET_COLUMNS[h]; if (key && r[i]?.trim()) (w as Record<string, unknown>)[key] = r[i].trim().replace(/^'/, ""); });
    if (!w.name && !w.email && !w.phone) continue;
    const fp = fingerprint(w.ref || w.email || w.phone || r.join("|"));
    if (seen.has(fp)) continue;
    seen.add(fp);
    if (w.receivedAt && Number.isNaN(Date.parse(w.receivedAt))) delete w.receivedAt;
    const result = await ingestWebsiteLead(w);
    if ("created" in result && result.created) created += 1;
  }
  await writeState(SHEET_STATE, { seen: [...seen].slice(-5000) });
  return { scanned: rows.length - 1, created };
}

const IGNORED_FROM = /(noreply|no-reply|donotreply|mailer-daemon|postmaster|newsletter|notification|bounce)/i;

/**
 * Converts one inbox message into a prospect on demand — same qualified
 * pipeline (company, Pappers, deal, task). Idempotent: links
 * the message to an existing lead instead of duplicating.
 */
export async function convertMessageToLead(messageId: string) {
  const m = await prisma.inboxMessage.findUnique({
    where: { id: messageId },
    select: { id: true, leadId: true, fromEmail: true, fromName: true, subject: true, text: true, snippet: true, ownerId: true },
  });
  if (!m) return { error: "Email introuvable" };
  const email = m.fromEmail.toLowerCase();
  const existing = await prisma.lead.findFirst({ where: { email }, select: { id: true } });
  if (existing) {
    if (!m.leadId) await prisma.inboxMessage.update({ where: { id: m.id }, data: { leadId: existing.id } });
    return { leadId: existing.id, created: false };
  }
  const name = (m.fromName ?? "").trim() || email.split("@")[0].replace(/[._-]+/g, " ");
  const parts = name.split(/\s+/);
  const assignee = await defaultAssignee();
  const leadId = await createInboundLead({
    firstName: parts[0] ?? name,
    lastName: parts.slice(1).join(" ") || "—",
    email, fromName: m.fromName,
    source: "INBOUND", tag: "entrant-mail",
    detail: `Email entrant converti manuellement.\n\nSujet : ${m.subject}\n${(m.text ?? m.snippet ?? "").slice(0, 2000)}`.trim(),
    ownerId: m.ownerId ?? assignee?.id ?? null,
  });
  await prisma.inboxMessage.update({ where: { id: m.id }, data: { leadId } });
  return { leadId, created: true };
}

/** AI gate: is this inbound email a real commercial inquiry? null = undecided (error), don't mark as checked. */
async function isSalesInquiry(subject: string | null, body: string): Promise<boolean | null> {
  if (!aiConfigured()) {
    // Without AI, keep it conservative: only obvious buying signals
    return /devis|tarif|prix|toit|toiture|démouss|demouss|façade|facade|bardage|nettoy|drone|rendez.?vous|rdv|intéress|visite|panneau/i.test(`${subject ?? ""} ${body}`);
  }
  try {
    const r = await claudeJson<{ isLead: boolean }>({
      system: [{ type: "text", text: "Tu filtres les emails entrants de Drone Éclat (nettoyage de toitures, façades et bardages par drone). Réponds isLead=true UNIQUEMENT si l'expéditeur est un vrai prospect ou client potentiel qui exprime un intérêt commercial (demande de devis, tarifs, nettoyage ou démoussage, visite, appel d'offres, partenariat sérieux). isLead=false pour newsletters, spam, notifications automatiques, factures, candidatures, messages personnels, réponses sans demande, phishing, ou tout doute. JSON strict." }],
      user: [{ type: "text", text: `Sujet : ${subject ?? ""}\n\n${body.slice(0, 2500)}` }],
      schema: { type: "object", additionalProperties: false, required: ["isLead"], properties: { isLead: { type: "boolean" } } } as unknown as Record<string, unknown>,
      maxTokens: 200,
      model: aiFastModel(),
    });
    return r.data.isLead;
  } catch { return null; }
}

/** Creates a lead for emails arriving from an address unknown in the CRM. */
export async function ingestEmailLeads() {
  const state = await readState<{ cursor?: string }>(MAIL_STATE, {});
  const cursor = state.cursor ? new Date(state.cursor) : new Date(Date.now() - 24 * 3600_000);
  const ownAddresses = new Set(
    (await prisma.outreachAccount.findMany({ select: { config: true } }))
      .map((a) => ((a.config as { user?: string })?.user ?? "").toLowerCase())
      .filter(Boolean),
  );
  const messages = await prisma.inboxMessage.findMany({
    where: { direction: "IN", isWarmup: false, isAutomated: false, createdAt: { gt: cursor }, ...(OWN_DOMAIN ? { NOT: { fromEmail: { endsWith: `@${OWN_DOMAIN}` } } } : {}) },
    orderBy: { createdAt: "asc" },
    take: 30,
    select: { fromEmail: true, fromName: true, subject: true, snippet: true, text: true, createdAt: true, ownerId: true },
  });
  const assignee = await defaultAssignee();
  let created = 0, latest = cursor;
  for (const m of messages) {
    if (m.createdAt > latest) latest = m.createdAt;
    const email = m.fromEmail.toLowerCase();
    if (ownAddresses.has(email) || IGNORED_FROM.test(email)) continue;
    if (await prisma.lead.count({ where: { email } })) continue;
    // Only a clear commercial interest becomes a lead — newsletters/spam/noise are skipped
    if (!(await isSalesInquiry(m.subject, (m.text ?? m.snippet ?? "").slice(0, 2500)))) continue;
    const name = (m.fromName ?? "").trim() || email.split("@")[0].replace(/[._-]+/g, " ");
    const parts = name.split(/\s+/);
    await createInboundLead({
      firstName: parts[0] ?? name,
      lastName: parts.slice(1).join(" ") || "—",
      email, fromName: m.fromName,
      source: "INBOUND", tag: "entrant-mail",
      detail: `Email entrant sur une boîte connectée.\n\nSujet : ${m.subject}\n${(m.text ?? m.snippet ?? "").slice(0, 2000)}`.trim(),
      ownerId: m.ownerId ?? assignee?.id ?? null,
    });
    created += 1;
  }
  await writeState(MAIL_STATE, { cursor: latest.toISOString() });
  const rescan = await rescanOldInboundEmails(ownAddresses);
  const cleanup = await cleanupIngestedEmailLeads();
  return { scanned: messages.length, created, rescanCreated: rescan.created, reviewed: cleanup.reviewed, removed: cleanup.removed };
}

/**
 * Backfill the other way: senders whose emails predate the cursor (connected
 * before ingestion existed) get checked once — qualified inquiries become
 * leads too. ~10 senders per cycle.
 */
const SCAN_STATE = "inbound-mail-senders-checked";

async function rescanOldInboundEmails(ownAddresses: Set<string>) {
  const state = await readState<{ emails?: string[] }>(SCAN_STATE, {});
  const checked = new Set(state.emails ?? []);
  const since = new Date(Date.now() - 90 * 86_400_000);
  const recent = await prisma.inboxMessage.findMany({
    where: { direction: "IN", isWarmup: false, isAutomated: false, receivedAt: { gte: since }, ...(OWN_DOMAIN ? { NOT: { fromEmail: { endsWith: `@${OWN_DOMAIN}` } } } : {}) },
    select: { fromEmail: true, fromName: true, subject: true, text: true, snippet: true, ownerId: true },
    orderBy: { receivedAt: "asc" },
    take: 500,
  });
  const bySender = new Map<string, (typeof recent)[number]>();
  for (const m of recent) {
    const e = m.fromEmail.toLowerCase();
    if (checked.has(e) || ownAddresses.has(e) || IGNORED_FROM.test(e)) continue;
    if (!bySender.has(e)) bySender.set(e, m);
  }
  const assignee = await defaultAssignee();
  let created = 0, scanned = 0;
  const reasons: string[] = [];
  for (const [email, m] of bySender) {
    if (scanned >= REVIEW_BATCH) break;
    scanned += 1;
    if (await prisma.lead.count({ where: { email } })) { checked.add(email); reasons.push(`${email}: déjà prospect`); continue; }
    // Only mark as checked on a definitive verdict — an AI error retries next cycle
    const verdict = await isSalesInquiry(m.subject, (m.text ?? m.snippet ?? "").slice(0, 2500));
    if (verdict !== null) checked.add(email);
    if (!verdict) { reasons.push(`${email}: ${verdict === null ? "erreur IA — re-essaie" : "pas une demande commerciale"}`); continue; }
    const name = (m.fromName ?? "").trim() || email.split("@")[0].replace(/[._-]+/g, " ");
    const parts = name.split(/\s+/);
    await createInboundLead({
      firstName: parts[0] ?? name,
      lastName: parts.slice(1).join(" ") || "—",
      email, fromName: m.fromName,
      source: "INBOUND", tag: "entrant-mail",
      detail: `Email entrant sur une boîte connectée (rattrapage).\n\nSujet : ${m.subject}\n${(m.text ?? m.snippet ?? "").slice(0, 2000)}`.trim(),
      ownerId: m.ownerId ?? assignee?.id ?? null,
    });
    created += 1;
    reasons.push(`${email}: LEAD CRÉÉ`);
  }
  await writeState(SCAN_STATE, { emails: [...checked].slice(-5000) });
  return { scanned, created, pending: bySender.size, reasons };
}

/**
 * Backfill: re-checks leads previously auto-created from inbound emails with
 * the AI gate; deletes the ones that are not real inquiries (their deals,
 * tasks cascade — inbox messages are only unlinked). A few per
 * cycle so the AI cost stays bounded.
 */
const REVIEW_STATE = "inbound-mail-leads-reviewed";
const REVIEW_BATCH = 25;

/**
 * Wipes the rescan/review checkpoints so every sender gets re-evaluated.
 * At most once per 6 h — otherwise each manual click would re-check the
 * same first senders and never progress.
 */
const RESET_STATE = "inbound-mail-full-scan-ts";

export async function resetInboundCheckpoints() {
  const { ts } = await readState<{ ts?: number }>(RESET_STATE, {});
  if (ts && Date.now() - ts < 6 * 3_600_000) return { reset: false };
  await prisma.integrationState.deleteMany({ where: { id: { in: [SCAN_STATE, REVIEW_STATE] } } });
  await writeState(RESET_STATE, { ts: Date.now() });
  return { reset: true };
}

async function cleanupIngestedEmailLeads() {
  const state = await readState<{ ids?: string[] }>(REVIEW_STATE, {});
  const reviewed = new Set(state.ids ?? []);
  const leads = await prisma.lead.findMany({
    where: { source: "INBOUND", tags: { has: "entrant-mail" }, id: { notIn: [...reviewed] } },
    select: {
      id: true, email: true,
      calls: { take: 1, select: { id: true } },
      appointments: { take: 1, select: { id: true } },
      inboxMessages: { where: { direction: "IN" }, orderBy: { receivedAt: "asc" }, take: 1, select: { subject: true, text: true, snippet: true } },
    },
    take: REVIEW_BATCH,
  });
  let removed = 0;
  for (const lead of leads) {
    reviewed.add(lead.id);
    const msg = lead.inboxMessages[0];
    if (!msg) continue;
    // Never delete a lead the team actually engaged with (call, meeting)
    const engaged = lead.calls.length > 0 || lead.appointments.length > 0;
    const verdict = await isSalesInquiry(msg.subject, (msg.text ?? msg.snippet ?? "").slice(0, 2500));
    if (!engaged && verdict === false) {
      await prisma.lead.delete({ where: { id: lead.id } });
      removed += 1;
    }
  }
  await writeState(REVIEW_STATE, { ids: [...reviewed].slice(-5000) });
  return { reviewed: leads.length, removed };
}
