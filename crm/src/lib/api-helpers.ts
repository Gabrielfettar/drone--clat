import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { Prisma } from "@prisma/client";

/** Erreur métier renvoyée telle quelle au client (message en français, code HTTP). */
export class ApiError extends Error {
  constructor(message: string, public status = 400) { super(message); }
}

/** Lit un corps JSON borné, en refusant les requêtes d'une autre origine. */
export async function apiBody(req: Request, maxBytes = 256_000) {
  if (!req.headers.get("content-type")?.includes("application/json")) throw new ApiError("JSON requis", 415);
  const origin = req.headers.get("origin");
  if (origin && origin !== new URL(req.url).origin && origin !== process.env.NEXTAUTH_URL?.replace(/\/$/, "")) throw new ApiError("Origine refusée", 403);
  const reader = req.body?.getReader();
  if (!reader) throw new ApiError("Corps manquant");
  let size = 0;
  const chunks: Uint8Array[] = [];
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) { await reader.cancel(); throw new ApiError("Requête trop volumineuse", 413); }
    chunks.push(value);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString("utf8")); }
  catch { throw new ApiError("JSON invalide"); }
}

/** Enveloppe une route API : erreurs métier, validation et conflits renvoyés proprement. */
export async function apiHandler(action: () => Promise<Response>) {
  try { return await action(); }
  catch (error) {
    if (error instanceof ApiError) return NextResponse.json({ error: error.message }, { status: error.status });
    if (error instanceof ZodError) return NextResponse.json({ error: "Certains champs sont invalides", issues: error.issues.map((i) => `${i.path.join(".")} : ${i.message}`) }, { status: 422 });
    if (error instanceof Prisma.PrismaClientKnownRequestError && ["P2002", "P2034"].includes(error.code)) return NextResponse.json({ error: "La fiche a changé. Rechargez avant de réessayer." }, { status: 409 });
    console.error("API operation failed", error instanceof Prisma.PrismaClientKnownRequestError ? error.code : error);
    return NextResponse.json({ error: "Opération impossible. Vérifiez la disponibilité de la base et son schéma." }, { status: 500 });
  }
}
