import { createHash } from "node:crypto";

export type CampaignContent = { name: string; description?: string | null; steps: unknown; presentation?: unknown; senderAccountIds: string[]; accountId?: string | null };
const stable = (value: unknown): string => {
  if (Array.isArray(value)) return `[${value.map(stable).join(",")}]`;
  if (value && typeof value === "object") return `{${Object.entries(value).filter(([, v]) => v !== undefined).sort(([a], [b]) => a.localeCompare(b)).map(([key, v]) => `${JSON.stringify(key)}:${stable(v)}`).join(",")}}`;
  return JSON.stringify(value) ?? "null";
};
export function campaignContentHash(content: CampaignContent, senders: unknown = []) {
  return createHash("sha256").update(stable({ renderer: 1, name: content.name, description: content.description ?? "", steps: content.steps, presentation: content.presentation ?? null, senderAccountIds: [...content.senderAccountIds].sort(), accountId: content.accountId ?? null, senders })).digest("hex");
}
export function campaignCanApprove(sequence: { testedAt: Date | null; testedHash: string | null }, hash: string, sendersReady: boolean, needsEmailTest = true) {
  return sendersReady && (!needsEmailTest || Boolean(sequence.testedAt && sequence.testedHash === hash));
}
export function campaignReviewValid(sequence: { kind: string; approvedAt: Date | null; approvedHash: string | null }, hash: string) {
  return sequence.kind === "FOLLOW_UP" || Boolean(sequence.approvedAt && sequence.approvedHash === hash);
}
