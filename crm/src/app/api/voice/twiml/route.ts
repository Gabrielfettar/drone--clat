import { prisma } from "@/lib/db";
import { can } from "@/lib/permissions";
import { callerIdFor, formParams, isFromTwilio, normalizeE164, publicBaseUrl, twiml, voiceSettings, xmlEscape } from "@/lib/voice";
import type { Role } from "@prisma/client";

export const dynamic = "force-dynamic";

const say = (text: string) => twiml(`<Say language="fr-FR">${xmlEscape(text)}</Say><Hangup/>`);

/**
 * Twilio demande quoi faire quand le casque d'un utilisateur lance un appel.
 * On n'appelle que le numéro d'une fiche du CRM (jamais un numéro libre envoyé par le navigateur).
 */
export async function POST(req: Request) {
  const p = await formParams(req);
  if (!(await isFromTwilio(req, p))) return new Response("Signature Twilio invalide", { status: 403 });
  const userId = (p.From ?? "").replace(/^client:/, "");
  const user = userId ? await prisma.user.findUnique({ where: { id: userId }, select: { id: true, role: true, isActive: true } }) : null;
  if (!user?.isActive || !can(user.role as Role, "call.log")) return say("Utilisateur non autorisé.");
  // Un commercial n'appelle que ses propres prospects (même règle que l'accès aux fiches)
  const lead = p.leadId ? await prisma.lead.findFirst({ where: { id: p.leadId, ...(user.role === "SALES" ? { ownerId: user.id } : {}) }, select: { id: true, phone: true } }) : null;
  const to = normalizeE164(lead?.phone);
  if (!lead || !to) return say("Numéro du prospect introuvable ou invalide.");
  const callerId = await callerIdFor(user.id, await voiceSettings());
  if (!callerId) return say("Numéro affiché non configuré.");

  const call = await prisma.call.upsert({
    where: { externalId: `twilio:${p.CallSid}` },
    create: { leadId: lead.id, userId: user.id, source: "crm-voice", externalId: `twilio:${p.CallSid}`, outcome: "NO_ANSWER", outcomeLabel: "Appel en cours" },
    update: {},
  });
  const action = `${publicBaseUrl()}/api/voice/dial-done?c=${encodeURIComponent(call.id)}`;
  return twiml(`<Dial callerId="${xmlEscape(callerId)}" answerOnBridge="true" timeout="30" timeLimit="7200" action="${xmlEscape(action)}" method="POST"><Number>${xmlEscape(to)}</Number></Dial>`);
}
