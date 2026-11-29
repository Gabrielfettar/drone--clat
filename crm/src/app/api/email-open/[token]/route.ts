import { prisma } from "@/lib/db";
import { verifiedTrackingId } from "@/lib/email-tracking";
import { classifyOpenRequest } from "@/lib/email-signals";

export const dynamic = "force-dynamic";
const headers = { "Content-Type": "image/gif", "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0", "Referrer-Policy": "no-referrer", "X-Robots-Tag": "noindex" };

export function HEAD() {
  return new Response(null, { headers });
}

export async function GET(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const id = verifiedTrackingId(token, process.env.AUTH_SECRET ?? process.env.NEXTAUTH_SECRET ?? "");
  if (id) {
    const now = new Date();
    const where = { id, channel: "EMAIL" as const, status: { in: ["PENDING", "SENT", "DELIVERED", "REPLIED", "BOUNCED"] } };
    const classification = classifyOpenRequest(req.headers);
    const updates = [prisma.outreachMessage.updateMany({ where: { ...where, openedAt: null }, data: { openedAt: now } })];
    if (classification === "candidate") updates.push(prisma.outreachMessage.updateMany({ where: { ...where, openCandidateAt: null }, data: { openCandidateAt: now } }));
    if (classification === "automated") updates.push(prisma.outreachMessage.updateMany({ where: { ...where, automatedOpenAt: null }, data: { automatedOpenAt: now } }));
    await Promise.all(updates).catch(() => console.error("[email-open] event storage unavailable"));
  }
  return new Response(Buffer.from("R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7", "base64"), { headers });
}
