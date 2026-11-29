export type DeliverySignal = { messageId: string; recipient: string; action: "failed" | "delivered" | "delayed"; status: string; diagnostic: string };
const unfold = (text: string) => text.replace(/\r?\n[ \t]+/g, " ");
const header = (text: string, key: string) => unfold(text).match(new RegExp(`^${key}:\\s*(.*)$`, "im"))?.[1]?.trim() ?? "";
export const messageIds = (text: string) => [...new Set(text.match(/<[^<>\s]{1,250}>/g) ?? [])].slice(-30);

export function incomingEmailSignals(source: string, decodedParts: { contentType: string; content: string }[] = []) {
  const headers = source.split(/\r?\n\r?\n/, 1)[0].slice(0, 64000);
  const contentType = header(headers, "Content-Type");
  const deliveryReport = /^multipart\/report(?:\s*;|\s*$)/i.test(contentType) && /report-type\s*=\s*["']?delivery-status(?:["';\s]|$)/i.test(contentType);
  const auto = header(headers, "Auto-Submitted").split(";")[0].trim().toLowerCase();
  const automatic = deliveryReport || Boolean(auto && auto !== "no") || [header(headers, "X-Autoreply"), header(headers, "X-Autorespond")].some((value) => Boolean(value) && !/^(no|false|0)$/i.test(value));
  const references = messageIds(`${header(headers, "References")} ${header(headers, "In-Reply-To")}`);
  if (!deliveryReport) return { automatic, deliveryReport, references, deliveries: [] as DeliverySignal[] };
  const rawStatus = [...source.matchAll(/content-type:\s*message\/delivery-status[^\r\n]*(?:\r?\n[^\r\n]+)*?\r?\n\r?\n([\s\S]*?)(?=\r?\n--|$)/gi)].map((match) => match[1]);
  const statusText = [...decodedParts.filter((part) => part.contentType.toLowerCase().startsWith("message/delivery-status")).map((part) => part.content), ...rawStatus].join("\n\n");
  const originalHeaders = [...decodedParts.filter((part) => /^(message\/rfc822|text\/rfc822-headers)/i.test(part.contentType)).map((part) => part.content.split(/\r?\n\r?\n/, 1)[0]), ...[...source.matchAll(/content-type:\s*(?:message\/rfc822|text\/rfc822-headers)[^\r\n]*(?:\r?\n[^\r\n]+)*?\r?\n\r?\n([\s\S]*?)(?=\r?\n--|$)/gi)].map((match) => match[1].split(/\r?\n\r?\n/, 1)[0])];
  const originalIds = [...new Set([...messageIds(header(statusText, "Original-Message-ID")), ...originalHeaders.flatMap((part) => messageIds(header(part, "Message-ID")))])];
  const originalId = originalIds.length === 1 ? originalIds[0] : originalIds.length === 0 ? messageIds(header(headers, "In-Reply-To")).at(-1) : undefined;
  const deliveries: DeliverySignal[] = [];
  if (!originalId) return { automatic, deliveryReport, references, deliveries };
  for (const block of statusText.split(/\r?\n\s*\r?\n/)) {
    const recipient = header(block, "Final-Recipient").replace(/^rfc822\s*;\s*/i, "").trim().toLowerCase();
    const action = header(block, "Action").toLowerCase();
    const status = header(block, "Status");
    if (!/^[^\s<>;@]+@[^\s<>;@]+$/.test(recipient) || !/^[245]\.\d{1,3}\.\d{1,3}$/.test(status)) continue;
    if (!((action === "failed" && status.startsWith("5.")) || (action === "delayed" && status.startsWith("4.")) || (action === "delivered" && status.startsWith("2.")))) continue;
    deliveries.push({ messageId: originalId, recipient, action, status, diagnostic: header(block, "Diagnostic-Code").slice(0, 1000) });
  }
  return { automatic, deliveryReport, references, deliveries: [...new Map(deliveries.map((signal) => [`${signal.messageId}:${signal.recipient}:${signal.action}:${signal.status}`, signal])).values()] };
}

export function classifyOpenRequest(headers: Headers): "candidate" | "automated" | "unknown" {
  const agent = headers.get("user-agent") ?? "";
  const purpose = `${headers.get("purpose") ?? ""} ${headers.get("sec-purpose") ?? ""} ${headers.get("x-purpose") ?? ""}`;
  if (/prefetch|prerender|preview/i.test(purpose) || /GoogleImageProxy|YahooMailProxy|bingpreview|Proofpoint|Mimecast|Barracuda|SafeLinks|HeadlessChrome|bot\b|crawler|spider|scanner|curl|wget|python-requests|Go-http-client|facebookexternalhit|Slackbot|Twitterbot|Discordbot/i.test(agent)) return "automated";
  return agent ? "candidate" : "unknown";
}

export function smtpFailureKind(error: unknown): "REJECTED" | "TECHNICAL" {
  const value = error as { responseCode?: number; code?: string };
  return value?.code !== "EAUTH" && Number(value?.responseCode) >= 550 && Number(value?.responseCode) <= 554 ? "REJECTED" : "TECHNICAL";
}
export const signalRate = (events: number, eligible: number) => eligible > 0 ? Math.round(events / eligible * 100) : null;
