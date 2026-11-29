import { prisma } from "@/lib/db";
import { readMailbox } from "@/lib/mailbox";
import { mailboxHealth } from "@/lib/warmup";
import { campaignPlan } from "@/lib/warmup-plan";

export type SenderOption = {
  id: string;
  name: string;
  fromAddress: string;
  smtpStatus: string | null;
  smtpError: string | null;
  imapStatus: string | null;
  quota: number;
  phase: string;
  isDefault: boolean;
  active: boolean;
};

export async function senderOptions(ownerId: string): Promise<SenderOption[]> {
  const accounts = await prisma.outreachAccount.findMany({ where: { ownerId, channel: "EMAIL", kind: "OUTREACH" }, orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }] });
  const health = await mailboxHealth(accounts.map((a) => a.id));
  return accounts.map((a) => {
    const plan = campaignPlan(a, health[a.id]);
    return {
      id: a.id,
      name: a.name,
      fromAddress: readMailbox(a).fromAddress,
      smtpStatus: a.smtpStatus,
      smtpError: a.smtpError,
      imapStatus: a.imapStatus,
      quota: plan.limit,
      phase: plan.phase,
      isDefault: a.isDefault,
      active: a.active,
    };
  });
}
