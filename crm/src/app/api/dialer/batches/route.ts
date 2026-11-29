import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { auth } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { dialerSecret, dialerUrl, signBody } from "@/lib/dialer-link";
import type { Role } from "@prisma/client";

export const dynamic = "force-dynamic";

const MAX_LEADS = 2000;

/** Envoie des leads du CRM au dialer, qui les appelle. Réservé aux rôles qui peuvent loguer des appels. */
export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!can(session.user.role as Role, "call.log")) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const secret = dialerSecret();
  const url = dialerUrl();
  if (!secret || !url) return NextResponse.json({ error: "Dialer link not configured" }, { status: 503 });

  const body = await req.json().catch(() => null);
  const leadIds: unknown = body?.leadIds;
  if (!Array.isArray(leadIds) || !leadIds.length || leadIds.length > MAX_LEADS || !leadIds.every((id) => typeof id === "string")) {
    return NextResponse.json({ error: `leadIds: 1 à ${MAX_LEADS} identifiants` }, { status: 400 });
  }

  const leads = await prisma.lead.findMany({
    where: { id: { in: leadIds as string[] } },
    select: { id: true, firstName: true, lastName: true, phone: true, companyName: true },
  });
  const contacts = leads
    .filter((l) => l.phone)
    .map((l) => ({
      crmLeadId: l.id,
      phone: l.phone,
      name: [l.firstName, l.lastName].filter(Boolean).join(" "),
      company: l.companyName ?? "",
    }));

  const name = typeof body?.name === "string" && body.name.trim() ? body.name.trim().slice(0, 80) : `CRM ${new Date().toLocaleDateString("fr-FR")}`;
  const payload = JSON.stringify({ name, contacts });
  const timestamp = String(Date.now());
  const res = await fetch(`${url}/api/crm/batches`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-crm-timestamp": timestamp, "x-crm-signature": signBody(secret, timestamp, payload) },
    body: payload,
    signal: AbortSignal.timeout(20000),
  }).catch(() => null);

  const dialer = res ? await res.json().catch(() => null) : null;
  if (!res?.ok) return NextResponse.json({ error: "Le dialer n'a pas accepté le lot", dialer }, { status: 502 });
  return NextResponse.json({ sent: contacts.length, skipped: leadIds.length - contacts.length, dialer });
}
