import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { logAudit } from "@/lib/audit";
import { apiBody, apiHandler } from "@/lib/api-helpers";
import { requireUser } from "@/lib/session-guard";
import { droneInput } from "@/lib/drones";

/** Ajoute un drone à la flotte. */
export async function POST(req: Request) {
  return apiHandler(async () => {
    const me = await requireUser("compliance.manage");
    const input = droneInput.parse(await apiBody(req));
    const drone = await prisma.drone.create({ data: input });
    await logAudit({ userId: me.id, action: "drone.create", entityType: "Drone", entityId: drone.id });
    return NextResponse.json(drone, { status: 201 });
  });
}
