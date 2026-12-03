/**
 * Mail de proposition commerciale, construit à partir de la fiche (fonction pure, testée).
 * Règle : aucun prix inventé. Le montant vient d'un devis du CRM, sinon de la grille réglée
 * dans les variables d'environnement (estimation indicative), sinon il n'y a pas de montant
 * et le mail demande ce qui manque pour chiffrer.
 */

export type ProposalInput = {
  firstName?: string | null;
  lastName?: string | null;
  civility?: string | null; // M., Mme
  clientType?: string | null; // PARTICULIER, ENTREPRISE…
  building?: string | null;
  services?: string[] | null;
  surfaceM2?: number | null;
  material?: string | null;
  city?: string | null;
  streetAddress?: string | null;
  photosReceived?: boolean;
  quote?: { number: string; title: string; totalHtCents: number; totalTtcCents: number; status: string; validUntil: Date; link?: string | null } | null;
  estimateEuros?: number | null; // estimation de la grille (€ HT), seulement si la grille est réglée
  tradeName: string;
  phone?: string | null;
};

const eurosFr = (euros: number) => `${new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 }).format(Math.round(euros)).replace(/ | /g, " ")} €`;
const centsFr = (cents: number) => `${new Intl.NumberFormat("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(cents / 100).replace(/ | /g, " ")} €`;
const dateFr = (d: Date) => d.toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Paris" });

function listFr(items: string[]) {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} et ${items.at(-1)}`;
}

/** Ce qu'il manque pour chiffrer sérieusement. */
export function missingForQuote(input: Pick<ProposalInput, "surfaceM2" | "photosReceived" | "streetAddress" | "city" | "services">) {
  const missing: string[] = [];
  if (!input.streetAddress && !input.city) missing.push("l'adresse du bâtiment");
  if (!input.photosReceived) missing.push("trois ou quatre photos (vue d'ensemble et gros plans)");
  if (!input.surfaceM2) missing.push("la surface approximative, si vous la connaissez");
  if (!input.services?.length) missing.push("ce que vous souhaitez faire nettoyer (toiture, façade, bardage…)");
  return missing;
}

export function buildProposalEmail(input: ProposalInput): { subject: string; body: string; priced: "QUOTE" | "ESTIMATE" | "NONE" } {
  const services = (input.services ?? []).filter((s) => s && s !== "Autre demande");
  const scope = services.length ? listFr(services.map((s) => s.toLowerCase())) : "le nettoyage par drone";
  const where = input.city ? ` à ${input.city}` : "";
  const name = input.lastName?.trim();
  const hello = name && input.civility ? `Bonjour ${input.civility} ${name},` : input.firstName ? `Bonjour ${input.firstName},` : "Bonjour,";

  const recap = [
    input.building && input.building !== "Autre" ? input.building.toLowerCase() : null,
    input.surfaceM2 ? `environ ${input.surfaceM2} m²` : null,
    input.material && input.material !== "Je ne sais pas" ? input.material.toLowerCase() : null,
  ].filter(Boolean) as string[];

  const paragraphs: string[] = [hello];
  paragraphs.push(
    `Merci pour votre demande. Voici notre proposition pour ${scope}${where}${recap.length ? ` (${recap.join(", ")})` : ""}.`,
  );
  paragraphs.push(
    [
      "Ce que comprend l'intervention :",
      "- un nettoyage réalisé par drone, sans échafaudage ni nacelle, en limitant le piétinement de la toiture ;",
      "- une intervention rapide, qui limite le temps d'immobilisation du bâtiment ;",
      "- un rapport photo avant / après à la fin de l'intervention.",
    ].join("\n"),
  );

  let priced: "QUOTE" | "ESTIMATE" | "NONE" = "NONE";
  const quote = input.quote && input.quote.totalHtCents > 0 ? input.quote : null;
  if (quote) {
    priced = "QUOTE";
    paragraphs.push(
      [
        `Notre tarif : ${centsFr(quote.totalHtCents)} HT, soit ${centsFr(quote.totalTtcCents)} TTC (devis ${quote.number}, valable jusqu'au ${dateFr(quote.validUntil)}).`,
        quote.link ? `Vous pouvez le consulter et l'accepter en ligne : ${quote.link}` : "Le devis détaillé vous est envoyé séparément.",
      ].join("\n"),
    );
  } else if (input.estimateEuros && input.estimateEuros > 0) {
    priced = "ESTIMATE";
    paragraphs.push(
      `Sur la base des informations reçues, l'intervention est estimée à ${eurosFr(input.estimateEuros)} HT. Ce montant est indicatif : nous le confirmons par un devis ferme après l'étude des photos.`,
    );
  }
  if (priced !== "NONE" && input.clientType === "PARTICULIER" && /maison|immeuble|logement/i.test(input.building ?? "maison")) {
    paragraphs.push("Pour un logement achevé depuis plus de deux ans, la TVA peut être ramenée à 10 % sur attestation.");
  }

  const missing = missingForQuote(input);
  if (priced === "NONE") {
    paragraphs.push(
      missing.length
        ? `Pour vous envoyer un devis chiffré et ferme, il nous manque seulement ${listFr(missing)}. Répondez simplement à ce mail avec ces éléments : l'étude est gratuite et sans engagement.`
        : "Nous préparons votre devis chiffré et vous l'envoyons très rapidement. L'étude est gratuite et sans engagement.",
    );
  } else if (missing.length && priced === "ESTIMATE") {
    paragraphs.push(`Pour confirmer ce montant, il nous faudrait ${listFr(missing)}.`);
  }

  paragraphs.push(
    `La prochaine étape : un court appel de 10 minutes pour valider les détails et caler une date d'intervention.${input.phone ? ` Vous pouvez nous joindre au ${input.phone}, ou` : " Vous pouvez"} nous indiquer le créneau qui vous arrange en répondant à ce mail.`,
  );
  paragraphs.push("Bien cordialement,");

  const subject = quote
    ? `Votre proposition ${input.tradeName} — devis ${quote.number}`
    : `Votre proposition ${input.tradeName}${input.city ? ` — ${input.city}` : ""}`;
  return { subject, body: paragraphs.join("\n\n"), priced };
}
