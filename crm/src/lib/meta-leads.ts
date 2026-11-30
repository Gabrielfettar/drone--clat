import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Publicités Meta (Facebook / Instagram) → CRM.
 * - Demandes du site venues d'une pub : `websiteSource()` les classe en META_ADS (ou GOOGLE).
 * - Formulaires instantanés (Lead Ads) : Meta appelle /api/inbound/meta-leads (webhook « leadgen »),
 *   on vérifie la signature, on relit le prospect dans l'API Graph et on le transforme en demande.
 * Pur (sans base) : testé dans meta-leads.test.ts.
 */

export const META_GRAPH_VERSION = process.env.META_GRAPH_VERSION || "v27.0";

/** Source CRM d'une demande du site, d'après l'origine calculée par le site. */
export function websiteSource(w: { acquisition?: string; utmSource?: string }): "META_ADS" | "GOOGLE" | "WEBSITE" {
  const acq = (w.acquisition ?? "").toLowerCase();
  const utm = (w.utmSource ?? "").toLowerCase();
  if (acq === "meta ads" || /^(fb|facebook|ig|instagram|meta|an)(\b|_|-|$)/.test(utm) || /^(facebook|instagram)/.test(acq)) return "META_ADS";
  if (acq === "google ads" || /^(google|adwords)(\b|_|-|$)/.test(utm) && /cpc|ads|paid/.test(acq)) return "GOOGLE";
  return "WEBSITE";
}

/** Vérifie l'en-tête X-Hub-Signature-256 (HMAC SHA-256 du corps brut avec le secret de l'app Meta). */
export function validMetaSignature(rawBody: string, header: string | null, appSecret: string | undefined) {
  if (!appSecret || !header?.startsWith("sha256=")) return false;
  const expected = createHmac("sha256", appSecret).update(rawBody, "utf8").digest("hex");
  const got = header.slice(7);
  if (got.length !== expected.length || !/^[0-9a-f]+$/i.test(got)) return false;
  return timingSafeEqual(Buffer.from(got, "hex"), Buffer.from(expected, "hex"));
}

export type LeadgenEvent = { leadgenId: string; pageId?: string; formId?: string; adId?: string; createdTime?: number };

/** Extrait les prospects d'une notification webhook Meta (objet « page », champ « leadgen »). */
export function leadgenEvents(body: unknown): LeadgenEvent[] {
  const out: LeadgenEvent[] = [];
  const b = body as { object?: string; entry?: { changes?: { field?: string; value?: Record<string, unknown> }[] }[] };
  if (b?.object !== "page" || !Array.isArray(b.entry)) return out;
  for (const e of b.entry.slice(0, 50)) {
    for (const c of (Array.isArray(e?.changes) ? e.changes : []).slice(0, 50)) {
      const v = c?.value ?? {};
      const id = v.leadgen_id;
      if (c?.field !== "leadgen" || (typeof id !== "string" && typeof id !== "number")) continue;
      if (!/^\d{5,25}$/.test(String(id))) continue;
      out.push({
        leadgenId: String(id),
        pageId: v.page_id != null ? String(v.page_id) : undefined,
        formId: v.form_id != null ? String(v.form_id) : undefined,
        adId: v.ad_id != null ? String(v.ad_id) : undefined,
        createdTime: typeof v.created_time === "number" ? v.created_time : undefined,
      });
    }
  }
  return out;
}

/** Réponse de l'API Graph pour un prospect (GET /{leadgen_id}). */
export type GraphLead = {
  id: string;
  created_time?: string;
  field_data?: { name?: string; values?: string[] }[];
  campaign_name?: string;
  adset_name?: string;
  ad_name?: string;
  form_id?: string;
  platform?: string;
  is_organic?: boolean;
};

const norm = (s: string) => s.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");

/** Champs standards Meta (et variantes françaises des questions personnalisées) → champs du CRM. */
const KNOWN: Record<string, "name" | "first" | "last" | "email" | "phone" | "city" | "postalCode" | "address" | "company" | "surface" | "service" | "building"> = {
  full_name: "name", nom_complet: "name", nom_et_prenom: "name", prenom_et_nom: "name",
  first_name: "first", prenom: "first",
  last_name: "last", nom: "last", nom_de_famille: "last",
  email: "email", e_mail: "email", adresse_e_mail: "email", work_email: "email",
  phone_number: "phone", phone: "phone", telephone: "phone", numero_de_telephone: "phone", work_phone_number: "phone",
  city: "city", ville: "city", commune: "city",
  zip_code: "postalCode", post_code: "postalCode", postal_code: "postalCode", code_postal: "postalCode", zip: "postalCode",
  street_address: "address", adresse: "address", adresse_postale: "address",
  company_name: "company", entreprise: "company", societe: "company", nom_de_l_entreprise: "company",
  surface: "surface", surface_m2: "surface", surface_en_m2: "surface", surface_de_la_toiture: "surface", surface_de_la_toiture_m2: "surface",
  service: "service", prestation: "service", type_de_prestation: "service", type_d_intervention: "service", intervention: "service",
  batiment: "building", type_de_batiment: "building", type_de_bien: "building",
};

export type MetaLeadFields = {
  name: string; email?: string; phone?: string; city?: string; postalCode?: string; address?: string; company?: string;
  surface?: number; service?: string; building?: string; answers: string[];
  campaign?: string; adset?: string; ad?: string; platform?: string; organic: boolean; createdAt?: string;
};

/** Transforme un prospect de l'API Graph en champs exploitables (les questions non reconnues restent en clair). */
export function parseGraphLead(g: GraphLead): MetaLeadFields {
  const f: Partial<Record<string, string>> = {};
  const answers: string[] = [];
  for (const d of (g.field_data ?? []).slice(0, 60)) {
    const label = String(d?.name ?? "").slice(0, 120);
    const value = (Array.isArray(d?.values) ? d.values : []).map((v) => String(v).slice(0, 500)).join(", ").trim();
    if (!label || !value) continue;
    const n = norm(label);
    const key = KNOWN[n] ?? (n.startsWith("surface") ? "surface" : n.startsWith("code_postal") ? "postalCode" : undefined);
    if (key && !f[key]) f[key] = value;
    else answers.push(`${label.replace(/_/g, " ")} : ${value}`);
  }
  const name = (f.name ?? [f.first, f.last].filter(Boolean).join(" ")).trim();
  const surface = f.surface ? Number(f.surface.replace(/[^\d]/g, "")) || undefined : undefined;
  return {
    name, email: f.email?.toLowerCase(), phone: f.phone, city: f.city, postalCode: f.postalCode, address: f.address,
    company: f.company, surface, service: f.service, building: f.building, answers,
    campaign: g.campaign_name?.slice(0, 200), adset: g.adset_name?.slice(0, 200), ad: g.ad_name?.slice(0, 200),
    platform: g.platform === "ig" ? "Instagram" : g.platform === "fb" ? "Facebook" : g.platform || undefined,
    organic: g.is_organic === true, createdAt: g.created_time,
  };
}

/** Relit un prospect dans l'API Graph avec le jeton de la page. */
export async function fetchGraphLead(leadgenId: string, pageToken: string): Promise<GraphLead> {
  const fields = "created_time,field_data,campaign_name,adset_name,ad_name,form_id,platform,is_organic";
  const url = `https://graph.facebook.com/${META_GRAPH_VERSION}/${encodeURIComponent(leadgenId)}?fields=${fields}`;
  const res = await fetch(url, { headers: { Authorization: `Bearer ${pageToken}` }, signal: AbortSignal.timeout(15_000) });
  const json = (await res.json().catch(() => ({}))) as GraphLead & { error?: { message?: string } };
  if (!res.ok || json.error) throw new Error(`Graph ${res.status} ${json.error?.message ?? ""}`.trim());
  return json;
}

/**
 * La clé fournie peut être une clé d'utilisateur système (permanente) : on en déduit la clé de la page
 * (GET /{page}?fields=access_token), mise en cache 1 h. Si ça échoue, on utilise la clé telle quelle.
 */
let pageTokenCache: { at: number; source: string; token: string } | null = null;
export async function resolvePageToken(token: string, pageId: string | undefined) {
  if (!pageId) return token;
  if (pageTokenCache && pageTokenCache.source === token && Date.now() - pageTokenCache.at < 3600_000) return pageTokenCache.token;
  try {
    const res = await fetch(`https://graph.facebook.com/${META_GRAPH_VERSION}/${encodeURIComponent(pageId)}?fields=access_token`, {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(10_000),
    });
    const json = (await res.json().catch(() => ({}))) as { access_token?: string };
    if (res.ok && json.access_token) {
      pageTokenCache = { at: Date.now(), source: token, token: json.access_token };
      return json.access_token;
    }
  } catch {
    /* on garde la clé d'origine */
  }
  return token;
}
