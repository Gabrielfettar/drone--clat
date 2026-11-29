import { prisma } from "@/lib/db";
import { auth } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { ApiError } from "@/lib/api-helpers";
import { readMailbox } from "@/lib/mailbox";
import { campaignEmail } from "@/lib/campaign-email";
import { buildVars, renderTemplate, type SequenceStep } from "@/lib/outreach";
import { campaignContentHash, campaignReviewValid } from "@/lib/campaign-review-core";
import type { OutreachAccount, Role, Sequence } from "@prisma/client";

export async function campaignActor() {
  const session = await auth();
  if (!session?.user) throw new ApiError("Connexion requise", 401);
  if (!can(session.user.role as Role, "call.log")) throw new ApiError("Accès refusé", 403);
  return session.user;
}

export function campaignSample(sequence: Sequence, account: OutreachAccount, index: number) {
  const steps = sequence.steps as unknown as SequenceStep[];
  const step = steps[index];
  if (!step || step.channel !== "EMAIL") throw new ApiError("Étape email introuvable", 404);
  const variables = buildVars({ firstName: "Camille", lastName: "Martin", companyName: "Entreprise Exemple", sector: "Secteur de démonstration", city: "Paris" });
  const previous = steps.slice(0, index).filter((s) => s.channel === "EMAIL" && s.subject?.trim()).at(-1)?.subject ?? "Drone Éclat";
  const subject = renderTemplate(step.subject?.trim() || `Re: ${previous.replace(/^re:\s*/i, "")}`, variables);
  return { subject, ...campaignEmail(renderTemplate(step.body, variables), readMailbox(account).signature, sequence.presentation) };
}

export async function campaignReview(sequence: Sequence) {
  const ids = sequence.senderAccountIds.length ? sequence.senderAccountIds : sequence.accountId ? [sequence.accountId] : [];
  const accounts = ids.length ? await prisma.outreachAccount.findMany({ where: { id: { in: ids }, ownerId: sequence.ownerId, channel: "EMAIL", kind: "OUTREACH" }, orderBy: { id: "asc" } }) : [];
  const hash = campaignContentHash(sequence, accounts.map((account) => {
    const mailbox = readMailbox(account);
    return { id: account.id, active: account.active, fromName: mailbox.fromName, fromAddress: mailbox.fromAddress, signature: mailbox.signature };
  }));
  const needsEmailTest = (sequence.steps as unknown as SequenceStep[]).some((step) => step.channel === "EMAIL");
  const sendersReady = !needsEmailTest || (ids.length > 0 && accounts.length === ids.length && accounts.every((account) => {
    const mailbox = readMailbox(account);
    return account.active && Boolean(mailbox.host && mailbox.fromAddress && mailbox.pass);
  }));
  return { hash, accounts, valid: sendersReady && campaignReviewValid(sequence, hash), sendersReady, needsEmailTest };
}

export async function requireCampaignReview(sequence: Sequence) {
  if (sequence.kind === "FOLLOW_UP") return true;
  const review = await campaignReview(sequence);
  if (review.valid) return true;
  await prisma.sequence.updateMany({ where: { id: sequence.id, updatedAt: sequence.updatedAt }, data: { status: "PAUSED", approvedAt: null, approvedHash: null } });
  return false;
}
