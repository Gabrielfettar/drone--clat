import { createHmac, timingSafeEqual } from "node:crypto";

export function trackingToken(id: string, secret: string) {
  return `${id}.${createHmac("sha256", secret).update(`email-open:${id}`).digest("hex")}`;
}

export function verifiedTrackingId(token: string, secret: string) {
  if (!secret || !/^[a-zA-Z0-9_-]{1,64}\.[a-f0-9]{64}$/.test(token)) return null;
  const id = token.split(".")[0];
  return timingSafeEqual(Buffer.from(token), Buffer.from(trackingToken(id, secret))) ? id : null;
}

export function emailTrackingUrl(id: string) {
  const secret = process.env.AUTH_SECRET ?? process.env.NEXTAUTH_SECRET;
  const origin = process.env.NEXTAUTH_URL;
  if (!secret || !origin || !origin.startsWith("https://")) return undefined;
  return new URL(`/api/email-open/${trackingToken(id, secret)}`, origin).toString();
}
