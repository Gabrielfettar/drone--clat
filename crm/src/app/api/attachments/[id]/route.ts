import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { can } from "@/lib/permissions";
import type { Role } from "@prisma/client";

export const runtime = "nodejs";

/** Downloads a file received by email on a team mailbox. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) return new Response("Non autorisé", { status: 401 });
  // Les pièces jointes viennent des boîtes de l'équipe : réservées aux rôles qui lisent toutes les fiches.
  if (!can(session.user.role as Role, "lead.read.all")) return new Response("Interdit", { status: 403 });
  const file = await prisma.mailAttachment.findUnique({ where: { id: (await params).id } });
  if (!file) return new Response("Introuvable", { status: 404 });
  return new Response(new Uint8Array(file.content), {
    headers: {
      "Content-Type": file.contentType,
      "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(file.filename)}`,
      "Cache-Control": "private, no-store",
    },
  });
}
