import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { aiConfigured, aiProgramModel, claudeJson } from "@/lib/ai";
import { campaignActor } from "@/lib/campaign-review";
import { GUIDANCE_MAX, guidanceBlock } from "@/lib/guidance";
import { sequenceSchema } from "@/lib/sequence-schema";
import { apiHandler, apiBody, ApiError } from "@/lib/api-helpers";
import { businessContext } from "@/lib/business";
import { logAudit } from "@/lib/audit";

export const maxDuration = 300;
const requestSchema = z.object({ sector: z.string().trim().min(2).max(200), guidance: z.string().trim().max(GUIDANCE_MAX).default(""), count: z.number().int().min(2).max(8) }).strict();
const schema = { type: "object", additionalProperties: false, required: ["name", "description", "steps"], properties: {
  name: { type: "string" }, description: { type: "string" }, steps: { type: "array", items: { type: "object", additionalProperties: false, required: ["subject", "body", "delayHours"], properties: { subject: { type: "string" }, body: { type: "string" }, delayHours: { type: "integer" } } } },
} };

export async function POST(req: Request) {
  return apiHandler(async () => {
    const actor = await campaignActor();
    const input = requestSchema.parse(await apiBody(req));
    if (!aiConfigured()) throw new ApiError("La clé Anthropic n’est pas configurée", 503);
    const result = await claudeJson<{ name: string; description: string; steps: { subject: string; body: string; delayHours: number }[] }>({
      model: aiProgramModel(), maxTokens: 14000, schema,
      system: [{ type: "text", text: `Tu es le responsable commercial de Drone Éclat. Rédige une campagne de prospection email en français, adaptée à la cible et aux consignes humaines (syndics, bailleurs, entreprises, agriculteurs, mairies, agences immobilières, couvreurs partenaires…). Produis exactement ${input.count} emails : premier contact et relances cohérentes, de 60 à 140 mots chacune, avec des angles complémentaires (sécurité sans échafaudage, rapidité, entretien préventif, rapport photo avant/après) plutôt que des répétitions.
Variables disponibles : {polite}, {firstName}, {lastName}, {companyName}, {specialty}, {sector}, {city}. Ne laisse aucune autre variable. Corps en texte brut, sans HTML, sans Markdown, sans signature ni désinscription (ajoutées par le CRM). Pas de liens inventés. L’objet du premier email est obligatoire ; les relances peuvent avoir un objet vide pour rester dans le même fil. delayHours est le délai après cet email avant l’étape suivante, entre 24 et 720 heures. Les relances s’arrêtent en cas de réponse.
Privilégie une question simple et une prochaine étape réaliste (envoyer des photos, visite gratuite, devis).
${businessContext()}
Aucun email n’est envoyé par cette génération.` }],
      user: [{ type: "text", text: `Cible choisie : ${input.sector}\nNombre d’emails : ${input.count}${guidanceBlock(input.guidance)}` }],
    });
    if (!Array.isArray(result.data.steps) || result.data.steps.length !== input.count) throw new ApiError("Nombre d’étapes générées incorrect : relancez la génération", 502);
    const draft = sequenceSchema.pick({ name: true, description: true, steps: true }).parse({ ...result.data, steps: result.data.steps.map((step) => ({ ...step, id: randomUUID(), channel: "EMAIL", condition: "NO_REPLY" })) });
    if (!draft.steps[0].subject?.trim()) throw new ApiError("L’objet du premier email est manquant", 502);
    const variables = new Set(["polite", "firstName", "lastName", "companyName", "specialty", "sector", "city"]);
    if (draft.steps.some((step) => [...`${step.subject ?? ""}\n${step.body}`.matchAll(/\{(\w+)\}/g)].some((match) => !variables.has(match[1])))) throw new ApiError("Claude a utilisé une variable inconnue : relancez la génération.", 502);
    await logAudit({ userId: actor.id, action: "ai.campaign.generate", entityType: "Sequence", metadata: { sector: input.sector, model: result.model, ...result.usage } });
    return NextResponse.json({ draft, model: result.model }, { headers: { "Cache-Control": "no-store" } });
  });
}
