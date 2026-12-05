import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { logAudit } from "@/lib/audit";
import { apiBody, apiHandler, ApiError } from "@/lib/api-helpers";
import { requireUser } from "@/lib/session-guard";
import { droneInput } from "@/lib/drones";

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return apiHandler(async () => {
    const me = await requireUser("compliance.manage");
    const { id } = await params;
    const input = droneInput.partial().parse(await apiBody(req));
    const drone = await prisma.drone.update({ where: { id }, data: input }).catch(() => { throw new ApiError("Drone introuvable", 404); });
    await logAudit({ userId: me.id, action: "drone.update", entityType: "Drone", entityId: id, metadata: { fields: Object.keys(input) } });
    return NextResponse.json(drone);
  });
}
