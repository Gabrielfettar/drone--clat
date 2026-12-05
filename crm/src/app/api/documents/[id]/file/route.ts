import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { canOpenDocument } from "@/lib/compliance";
import type { Role } from "@prisma/client";

export const runtime = "nodejs";

/** Ouvre le fichier d'un document, après contrôle des droits document par document (tous les espaces). */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) return new Response("Connexion requise", { status: 401 });
  const doc = await prisma.complianceDocument.findUnique({ where: { id: (await params).id } });
  if (!doc?.content) return new Response("Introuvable", { status: 404 });
  if (!(await canOpenDocument({ id: session.user.id, role: session.user.role as Role }, doc))) return new Response("Introuvable", { status: 404 });
  const inline = new URL(req.url).searchParams.get("download") !== "1" && /^(application\/pdf|image\/)/.test(doc.contentType ?? "");
  return new Response(new Uint8Array(doc.content), {
    headers: {
      "Content-Type": doc.contentType ?? "application/octet-stream",
      "Content-Disposition": `${inline ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(doc.fileName ?? "document")}`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'; sandbox",
    },
  });
}
