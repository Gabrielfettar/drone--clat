import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { auth } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { logAudit } from "@/lib/audit";
import { geocodeFr } from "@/lib/geo";
import type { Prisma, Role } from "@prisma/client";

const str = z.string().max(300).optional();
const schema = z.object({
  clientType: z.enum(["PARTICULIER", "ENTREPRISE", "SYNDIC_COPRO", "BAILLEUR", "COLLECTIVITE", "AGRICOLE", "PATRIMOINE", "PARTENAIRE", "AUTRE"]).optional(),
  building: str, services: z.array(z.string().max(80)).max(10).optional(), surfaceM2: z.number().int().min(0).max(100000).nullable().optional(),
  material: str, height: str, condition: str, access: str, streetAddress: str, postalCode: str, city: str, photosUrl: z.string().max(1000).optional(),
}).strict();

/** Modifie le « bien à traiter » d'un prospect ; une nouvelle adresse est géocodée (distance depuis la base). */
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });
  const role = session.user.role as Role;
  if (!can(role, "lead.update")) return NextResponse.json({ error: "Accès refusé" }, { status: 403 });
  const { id } = await params;
  const lead = await prisma.lead.findFirst({ where: { id, ...(role === "SALES" ? { ownerId: session.user.id } : {}) }, select: { id: true, streetAddress: true, postalCode: true, city: true } });
  if (!lead) return NextResponse.json({ error: "Prospect introuvable" }, { status: 404 });
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Requête invalide" }, { status: 400 });
  const b = parsed.data;
  const text = (v: string | undefined) => (v === undefined ? undefined : v.trim() || null);
  if (b.postalCode && b.postalCode.trim() && !/^\d{5}$/.test(b.postalCode.trim())) return NextResponse.json({ error: "Code postal à 5 chiffres" }, { status: 400 });
  if (b.photosUrl && b.photosUrl.trim() && !/^https?:\/\//.test(b.photosUrl.trim())) return NextResponse.json({ error: "Lien des photos invalide (https://…)" }, { status: 400 });

  const data: Prisma.LeadUpdateInput = {
    clientType: b.clientType, building: text(b.building), services: b.services, surfaceM2: b.surfaceM2,
    material: text(b.material), height: text(b.height), condition: text(b.condition), access: text(b.access),
    streetAddress: text(b.streetAddress), postalCode: text(b.postalCode), city: text(b.city), photosUrl: text(b.photosUrl),
  };
  for (const k of Object.keys(data) as (keyof typeof data)[]) if (data[k] === undefined) delete data[k];

  const addressChanged = ["streetAddress", "postalCode", "city"].some((k) => k in data);
  const updated = await prisma.lead.update({ where: { id }, data });
  const notes: string[] = [];
  if (addressChanged) {
    const geo = await geocodeFr({ address: updated.streetAddress, postalCode: updated.postalCode, city: updated.city });
    if (geo) {
      await prisma.lead.update({ where: { id }, data: { latitude: geo.lat, longitude: geo.lng, distanceKm: geo.distanceKm, region: updated.region ?? geo.region } });
      notes.push(`≈ ${geo.distanceKm} km de la base`);
    } else {
      await prisma.lead.update({ where: { id }, data: { latitude: null, longitude: null, distanceKm: null } });
      notes.push("adresse non trouvée par la Base Adresse Nationale");
    }
  }
  const changed = Object.keys(data);
  await prisma.activity.create({ data: { type: "SYSTEM", title: "Bien à traiter mis à jour", description: changed.join(", "), leadId: id, userId: session.user.id } });
  await logAudit({ userId: session.user.id, action: "lead.property.update", entityType: "Lead", entityId: id, metadata: { fields: changed } });
  return NextResponse.json({ ok: true, notes });
}
