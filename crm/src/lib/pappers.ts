import { prisma } from "@/lib/db";
import { normalizeCompany } from "@/lib/utils";

const API = "https://api.pappers.fr/v2";
const CACHE_DAYS = 30;

export const pappersConfigured = () => Boolean(process.env.PAPPERS_API_KEY);

type PappersCompany = {
  siren?: string; nom_entreprise?: string; forme_juridique?: string; date_creation?: string; code_naf?: string; libelle_code_naf?: string;
  domaine_activite?: string; objet_social?: string; effectif?: string; tranche_effectif?: string; capital?: number;
  siege?: { siret?: string; adresse_ligne_1?: string; code_postal?: string; ville?: string };
  conventions_collectives?: { idcc?: number | string; nom?: string; confirmee?: boolean }[];
  representants?: { nom_complet?: string; qualite?: string }[];
  finances?: { annee?: number; chiffre_affaires?: number; resultat?: number; effectif?: number }[];
};

async function call<T>(path: string, params: Record<string, string>) {
  const url = new URL(`${API}${path}`);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  const res = await fetch(url, { headers: { "api-key": process.env.PAPPERS_API_KEY ?? "" }, signal: AbortSignal.timeout(20_000) });
  if (!res.ok) throw new Error(`Pappers ${res.status}`);
  return (await res.json()) as T;
}

/**
 * Enriches a company with its Pappers record (cached 30 days). Empty CRM fields are completed;
 * nothing already entered is overwritten. Without a SIREN, the company is searched by name and
 * only kept when the name matches exactly.
 */
export async function enrichCompanyFromPappers(companyId: string): Promise<PappersCompany | null> {
  if (!pappersConfigured()) return null;
  const company = await prisma.company.findUnique({ where: { id: companyId } });
  if (!company) return null;
  if (company.pappers && company.pappersAt && Date.now() - company.pappersAt.getTime() < CACHE_DAYS * 86_400_000) return company.pappers as PappersCompany;

  let siren = company.siren?.replace(/\D/g, "").slice(0, 9) || "";
  try {
    if (!siren) {
      const search = await call<{ resultats?: { siren: string; nom_entreprise?: string; siege?: { ville?: string } }[] }>("/recherche", { q: company.name, par_page: "5" });
      const hit = search.resultats?.find((r) => normalizeCompany(r.nom_entreprise) === normalizeCompany(company.name) && (!company.city || !r.siege?.ville || normalizeCompany(r.siege.ville) === normalizeCompany(company.city)));
      if (!hit) {
        await prisma.company.update({ where: { id: company.id }, data: { pappersAt: new Date() } });
        return null;
      }
      siren = hit.siren;
    }
    const p = await call<PappersCompany>("/entreprise", { siren });
    await prisma.company.update({
      where: { id: company.id },
      data: {
        pappers: JSON.parse(JSON.stringify(p)),
        pappersAt: new Date(),
        siren: company.siren || p.siren || undefined,
        siret: company.siret || p.siege?.siret || undefined,
        legalForm: company.legalForm || p.forme_juridique || undefined,
        naf: company.naf || p.code_naf?.replace(".", "") || undefined,
        streetAddress: company.streetAddress || p.siege?.adresse_ligne_1 || undefined,
        postalCode: company.postalCode || p.siege?.code_postal || undefined,
        city: company.city || p.siege?.ville || undefined,
        size: company.size || p.effectif || p.tranche_effectif || undefined,
        description: company.description || p.objet_social || undefined,
      },
    });
    return p;
  } catch {
    return (company.pappers as PappersCompany | null) ?? null;
  }
}

/** Pappers facts as plain text for the AI. */
export function pappersSummary(p: PappersCompany | null | undefined) {
  if (!p) return "";
  const lastFinance = p.finances?.find((f) => f.chiffre_affaires != null);
  return [
    p.nom_entreprise && `Dénomination : ${p.nom_entreprise} (${p.forme_juridique ?? "—"}, créée le ${p.date_creation ?? "—"})`,
    (p.libelle_code_naf || p.domaine_activite) && `Activité : ${[p.libelle_code_naf, p.domaine_activite].filter(Boolean).join(" — ")}`,
    p.objet_social && `Objet social : ${p.objet_social.slice(0, 600)}`,
    (p.effectif || p.tranche_effectif) && `Effectif : ${p.effectif ?? p.tranche_effectif}`,
    lastFinance && `Chiffre d’affaires ${lastFinance.annee} : ${lastFinance.chiffre_affaires?.toLocaleString("fr-FR")} €`,
    p.conventions_collectives?.length && `Convention collective : ${p.conventions_collectives.map((c) => `${c.nom} (IDCC ${c.idcc})`).join(", ")}`,
    p.representants?.length && `Dirigeants : ${p.representants.slice(0, 4).map((r) => `${r.nom_complet} (${r.qualite})`).join(", ")}`,
  ].filter(Boolean).join("\n");
}
