import { prisma } from "@/lib/db";
import { CALL_OUTCOME_META } from "@/lib/constants";
import { dialFailed, formParams, isFromTwilio, outcomeFromDial, twiml } from "@/lib/voice";

export const dynamic = "force-dynamic";

/** Fin d'appel (Twilio) : durée et issue technique, en attendant la qualification de l'appelant. */
export async function POST(req: Request) {
  const p = await formParams(req);
  if (!(await isFromTwilio(req, p))) return new Response("Signature Twilio invalide", { status: 403 });
  const id = new URL(req.url).searchParams.get("c");
  const call = id ? await prisma.call.findUnique({ where: { id }, include: { lead: { select: { firstName: true, lastName: true } } } }) : null;
  if (!call) return twiml("<Hangup/>");
  const duration = Math.max(0, Number(p.DialCallDuration) || 0);
  const qualified = call.outcomeLabel?.startsWith("Qualification");
  const outcome = outcomeFromDial(p.DialCallStatus, duration);
  const label = dialFailed(p.DialCallStatus) ? "échec (numéro invalide ou appel refusé par Twilio)" : CALL_OUTCOME_META[outcome].label.toLowerCase();
  await prisma.call.update({
    where: { id: call.id },
    data: { duration, endedAt: new Date(), ...(qualified ? {} : { outcome, outcomeLabel: `Appel CRM : ${label}` }) },
  });
  if (!qualified) {
    await prisma.activity.create({
      data: { type: "CALL", title: `a appelé ${[call.lead.firstName, call.lead.lastName].filter(Boolean).join(" ")}`, description: `${label[0].toUpperCase()}${label.slice(1)}${duration ? ` · ${Math.round(duration / 60)} min` : ""}`, leadId: call.leadId, userId: call.userId, metadata: { source: "crm-voice", callId: call.id } },
    });
  }
  await prisma.lead.update({ where: { id: call.leadId }, data: { lastContactAt: new Date() } }).catch(() => {});
  return twiml("<Hangup/>");
}
