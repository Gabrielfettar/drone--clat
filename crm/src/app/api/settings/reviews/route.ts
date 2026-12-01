import { NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { logAudit } from "@/lib/audit";
import { isReviewUrl, saveReviewSettings } from "@/lib/intervention-report";
import type { Role } from "@prisma/client";

export const dynamic = "force-dynamic";

/** Enregistre le lien « Demander des avis » de la fiche Google. */
export async function PUT(req: Request) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });
  if (!can(session.user.role as Role, "settings.write")) return NextResponse.json({ error: "Accès refusé" }, { status: 403 });
  const parsed = z.object({ googleReviewUrl: z.string().trim().max(500).nullable() }).strict().safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Requête invalide" }, { status: 400 });
  const url = parsed.data.googleReviewUrl || null;
  if (url && !isReviewUrl(url)) return NextResponse.json({ error: "Collez le lien donné par Google (il commence par https://g.page/… ou https://search.google.com/…)." }, { status: 422 });
  await saveReviewSettings(url);
  await logAudit({ userId: session.user.id, action: "settings.reviews", entityType: "settings", entityId: "review-settings" });
  return NextResponse.json({ ok: true, googleReviewUrl: url });
}
