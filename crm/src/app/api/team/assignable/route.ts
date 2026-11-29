import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { auth } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { apiHandler, ApiError } from "@/lib/api-helpers";
import { assignablePeople } from "@/lib/team";
import type { Role } from "@prisma/client";

/**
 * Qui envoyer sur un chantier : ?leadId= (position du client), &services=a|b, &day=ISO,
 * &interventionId= (pour ne pas se compter soi-même comme occupé).
 */
export async function GET(req: Request) {
  return apiHandler(async () => {
    const session = await auth();
    if (!session?.user) throw new ApiError("Connexion requise", 401);
    if (!can(session.user.role as Role, "intervention.write")) throw new ApiError("Accès refusé", 403);
    const q = new URL(req.url).searchParams;
    const leadId = q.get("leadId");
    const lead = leadId ? await prisma.lead.findUnique({ where: { id: leadId }, select: { latitude: true, longitude: true } }) : null;
    const day = q.get("day") ? new Date(q.get("day")!) : null;
    const people = await assignablePeople({
      target: lead?.latitude != null && lead.longitude != null ? { lat: lead.latitude, lng: lead.longitude } : null,
      services: q.get("services")?.split("|").filter(Boolean),
      day: day && !Number.isNaN(day.getTime()) ? day : null,
      excludeInterventionId: q.get("interventionId") ?? undefined,
    });
    return NextResponse.json(people);
  });
}
