export type OutreachChannel = "EMAIL" | "LINKEDIN" | "CALL";

export interface SequenceStep {
  id: string;
  channel: OutreachChannel;
  subject?: string;
  body: string;
  delayHours: number;
  condition?: "NO_REPLY" | "REPLIED";
  /** Email steps: attach the program PDF of the training dossier linked to the enrollment. */
  attachProgram?: boolean;
}

export function matchesStepCondition(step: Pick<SequenceStep, "condition">, replied: boolean) {
  return (step.condition === "REPLIED") === replied;
}

export function preservesStepOrder(previous: Pick<SequenceStep, "id">[], next: Pick<SequenceStep, "id">[]) {
  return previous.every((step, index) => next[index]?.id === step.id);
}

const CHANNEL_LABELS: Record<OutreachChannel, string> = {
  EMAIL: "Email",
  LINKEDIN: "LinkedIn",
  CALL: "Appel",
};

export function channelLabel(channel: OutreachChannel) {
  return CHANNEL_LABELS[channel];
}

export function renderTemplate(template: string, vars: Record<string, string | null | undefined>) {
  return template.replace(/\{(\w+)\}/g, (_, key) => {
    const value = vars[key];
    return value ?? `{${key}}`;
  });
}

export function buildVars(lead: {
  firstName?: string | null;
  lastName?: string | null;
  title?: string | null;
  companyName?: string | null;
  specialty?: string | null;
  sector?: string | null;
  city?: string | null;
}) {
  const polite = (name?: string | null) => {
    if (!name) return "Madame, Monsieur";
    return name.trim();
  };
  return {
    firstName: lead.firstName || "",
    lastName: lead.lastName || "",
    fullName: [lead.firstName, lead.lastName].filter(Boolean).join(" ") || "",
    title: lead.title || "",
    companyName: lead.companyName || "",
    specialty: lead.specialty || lead.sector || "",
    sector: lead.sector || "",
    city: lead.city || "",
    polite: polite(lead.firstName),
  };
}

export function leadCanReceive(lead: { email?: string | null; linkedinUrl?: string | null }, channel: OutreachChannel) {
  if (channel === "EMAIL") return Boolean(lead.email?.includes("@"));
  if (channel === "LINKEDIN") return Boolean(lead.linkedinUrl?.includes("linkedin.com"));
  return channel === "CALL"; // a call step creates a task, even without a phone number on file
}

export function chooseChannel(
  step: SequenceStep,
  lead: { email?: string | null; linkedinUrl?: string | null },
  override?: OutreachChannel | null,
): OutreachChannel | null {
  const preferred = override ?? step.channel;
  if (leadCanReceive(lead, preferred)) return preferred;
  const fallback: OutreachChannel = preferred === "EMAIL" ? "LINKEDIN" : "EMAIL";
  return leadCanReceive(lead, fallback) ? fallback : null;
}

export const OPT_OUT_TAG = "optout-email";

export const OPT_OUT_FOOTER = "Si vous ne souhaitez plus recevoir nos emails, répondez simplement « STOP ».";

export function composeEmailBody(body: string, signature?: string) {
  return [body.trimEnd(), signature?.trim(), `—\n${OPT_OUT_FOOTER}`].filter(Boolean).join("\n\n");
}

/** Text written by the sender, without the quoted original message. */
export function replyHead(text: string) {
  const lines: string[] = [];
  for (const line of text.split(/\r?\n/)) {
    if (/^\s*>/.test(line) || /(a écrit|wrote)\s*:\s*$/i.test(line) || /^-{2,}\s*(original|message d.origine)/i.test(line)) break;
    lines.push(line);
  }
  return lines.join("\n").trim();
}

export function isOptOutReply(text: string) {
  return /\b(stop|unsubscribe)\b|d[ée]sinscri|ne plus (me )?(contacter|recevoir)/i.test(replyHead(text).slice(0, 300));
}
