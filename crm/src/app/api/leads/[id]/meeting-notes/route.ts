import { NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { prisma } from "@/lib/db";
import { leadScope } from "@/lib/lead-access";
import { importMeetingNotes } from "@/lib/meeting-notes";
import { wisprShareLink } from "@/lib/meeting-notes-core";
import type { Role } from "@prisma/client";

export const maxDuration = 120;

const schema = z.object({
  title: z.string().trim().max(200).optional(),
  startsAt: z.string().datetime({ offset: true }).optional(),
  durationMin: z.number().int().min(1).max(600).optional(),
  notes: z.string().trim().min(10, "Collez le compte rendu (au moins quelques lignes)").max(100_000),
  transcript: z.string().max(400_000).optional(),
  url: z.string().trim().max(500).optional(),
  createTasks: z.boolean().optional(),
  source: z.enum(["WISPR", "MANUEL"]).optional(),
}).strict();

/** Import d'un compte rendu de rendez-vous (copié depuis Wispr Flow ou tapé) sur la fiche. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const role = session.user.role as Role;
  if (!can(role, "lead.update")) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const scope = leadScope(role, session.user.id);
  const { id } = await params;
  const lead = scope ? await prisma.lead.findFirst({ where: { id, ...scope }, select: { id: true } }) : null;
  if (!lead) return NextResponse.json({ error: "Prospect introuvable" }, { status: 404 });
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Requête invalide" }, { status: 400 });
  const input = parsed.data;
  const wispr = wisprShareLink(input.url);
  if (input.url && !wispr && !/^https:\/\//.test(input.url)) return NextResponse.json({ error: "Lien invalide" }, { status: 400 });
  try {
    const result = await importMeetingNotes({
      leadId: id, userId: session.user.id, title: input.title, startsAt: input.startsAt ? new Date(input.startsAt) : null,
      durationMin: input.durationMin, notes: input.notes, transcript: input.transcript, url: input.url || null,
      source: input.source ?? (wispr ? "WISPR" : "MANUEL"),
      createTasks: input.createTasks,
    });
    return NextResponse.json({ ok: true, ...result });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Import impossible" }, { status: 500 });
  }
}
