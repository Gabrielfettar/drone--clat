import { NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { apiBody, apiHandler, ApiError } from "@/lib/api-helpers";
import { setAutomation } from "@/lib/automations";
import type { Role } from "@prisma/client";

export const runtime = "nodejs";

const schema = z.object({ id: z.string().min(1).max(80), enabled: z.boolean() }).strict();

/** Allumer / couper une automatisation (administrateurs uniquement). */
export async function POST(req: Request) {
  return apiHandler(async () => {
    const session = await auth();
    if (!session?.user) throw new ApiError("Non autorisé", 401);
    if (!can(session.user.role as Role, "settings.write")) throw new ApiError("Réservé aux administrateurs", 403);
    const input = schema.parse(await apiBody(req));
    const r = await setAutomation(input.id, input.enabled, session.user.id);
    if (!r.ok) throw new ApiError(r.error, 422);
    return NextResponse.json({ ok: true, disabled: r.disabled });
  });
}
