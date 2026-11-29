import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { prisma } from "@/lib/db";
import { syncInboxes } from "@/lib/inbox";
import { runSequences } from "@/lib/sequences";
import { requireCampaignReview } from "@/lib/campaign-review";
import type { Role } from "@prisma/client";

export const maxDuration = 300;

export async function POST(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!can(session.user.role as Role, "call.log")) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const { id } = await params;
  const sequence = await prisma.sequence.findFirst({ where: { id, ownerId: session.user.id } });
  if (!sequence) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (!(await requireCampaignReview(sequence))) return NextResponse.json({ error: "La campagne doit être testée puis validée avant envoi." }, { status: 409 });
  if (sequence.status !== "ACTIVE") return NextResponse.json({ error: "La campagne est en pause" }, { status: 409 });

  await syncInboxes(session.user.id);
  const processed = await runSequences(50, { sequenceId: id });
  return NextResponse.json({ processed });
}
