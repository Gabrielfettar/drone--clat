import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { prisma } from "@/lib/db";
import { sequenceUpdateSchema } from "@/lib/sequence-schema";
import { preservesStepOrder } from "@/lib/outreach";
import { campaignContentHash } from "@/lib/campaign-review-core";
import { requireCampaignReview } from "@/lib/campaign-review";
import type { Role } from "@prisma/client";

async function session(write: boolean) {
  const s = await auth();
  if (!s?.user) return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  if (!can(s.user.role as Role, write ? "call.log" : "call.read")) return { error: NextResponse.json({ error: "Forbidden" }, { status: 403 }) };
  return { user: s.user };
}

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { user, error } = await session(false);
  if (error) return error;
  const { id } = await params;
  const sequence = await prisma.sequence.findFirst({
    where: { id, ownerId: user.id },
    include: {
      enrollments: {
        orderBy: { createdAt: "desc" },
        include: { lead: { select: { firstName: true, lastName: true, companyName: true, email: true } }, messages: { orderBy: { stepIndex: "asc" } } },
      },
    },
  });
  if (!sequence) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json({ sequence });
}

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { user, error } = await session(true);
  if (error) return error;
  const { id } = await params;
  const parsed = sequenceUpdateSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid" }, { status: 400 });
  const exists = await prisma.sequence.findFirst({ where: { id, ownerId: user.id } });
  if (!exists) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const { resumeCompleted, expectedUpdatedAt, ...data } = parsed.data;
  if (data.steps && exists.status !== "PAUSED") return NextResponse.json({ error: "Mettez la campagne en pause avant de modifier ses étapes." }, { status: 409 });
  if (data.steps && await prisma.outreachMessage.count({ where: { enrollment: { sequenceId: id }, status: "PENDING", createdAt: { gte: new Date(Date.now() - 15 * 60_000) } } })) return NextResponse.json({ error: "Un envoi est encore en cours. Gardez la campagne en pause et réessayez après sa fin." }, { status: 409 });
  if (data.steps && (!expectedUpdatedAt || expectedUpdatedAt !== exists.updatedAt.toISOString())) return NextResponse.json({ error: "La campagne a changé. Rechargez la page avant de modifier les étapes." }, { status: 409 });
  const oldSteps = exists.steps as { id: string; delayHours: number }[];
  if (data.steps && await prisma.sequenceEnrollment.count({ where: { sequenceId: id } })) {
    if (!preservesStepOrder(oldSteps, data.steps)) return NextResponse.json({ error: "Une campagne avec des inscrits conserve l’ordre de ses étapes existantes. Ajoutez les nouvelles étapes à la fin." }, { status: 400 });
  }
  if (data.senderAccountIds) {
    data.senderAccountIds = (
      await prisma.outreachAccount.findMany({ where: { id: { in: data.senderAccountIds }, ownerId: user.id, channel: "EMAIL", kind: "OUTREACH" }, select: { id: true } })
    ).map((a) => a.id);
  }
  const reviewChanged = exists.kind !== "FOLLOW_UP" && campaignContentHash(exists) !== campaignContentHash({ ...exists, ...data });
  if (data.status === "ACTIVE" && (reviewChanged || !(await requireCampaignReview(exists)))) return NextResponse.json({ error: "Testez et validez la version actuelle avant de lancer la campagne." }, { status: 409 });
  const reviewReset = reviewChanged ? { approvedAt: null, approvedHash: null, testedHash: null, testedAt: null, status: "PAUSED" } : {};
  const updated = await prisma.$transaction(async (tx) => {
    const changed = await tx.sequence.updateMany({ where: { id, updatedAt: exists.updatedAt }, data: { ...data, ...reviewReset } });
    if (!changed.count) return null;
    if (data.steps) {
      const enrollments = await tx.sequenceEnrollment.findMany({ where: { sequenceId: id, status: { in: resumeCompleted ? ["ACTIVE", "PAUSED", "COMPLETED"] : ["ACTIVE", "PAUSED"] } }, include: { messages: { where: { sentAt: { not: null } }, orderBy: { sentAt: "desc" }, take: 1 } } });
      for (const enrollment of enrollments) {
        if (enrollment.status === "COMPLETED" && (data.steps.length <= oldSteps.length || enrollment.currentStep < oldSteps.length)) continue;
        if (enrollment.currentStep >= data.steps.length) continue;
        if (enrollment.status !== "COMPLETED" && (enrollment.currentStep === 0 || data.steps[enrollment.currentStep - 1]?.delayHours === oldSteps[enrollment.currentStep - 1]?.delayHours)) continue;
        const last = enrollment.messages[0];
        const delay = enrollment.currentStep > 0 ? data.steps[enrollment.currentStep - 1]?.delayHours ?? 24 : 0;
        const scheduledAt = last?.sentAt ? new Date(last.sentAt.getTime() + delay * 3_600_000) : enrollment.scheduledAt ?? new Date();
        await tx.sequenceEnrollment.update({ where: { id: enrollment.id }, data: { scheduledAt, ...(enrollment.status === "COMPLETED" ? { status: "ACTIVE" } : {}) } });
      }
    }
    return tx.sequence.findUnique({ where: { id } });
  }, { timeout: 30_000 });
  if (!updated) return NextResponse.json({ error: "La campagne a été modifiée simultanément. Rechargez la page." }, { status: 409 });
  return NextResponse.json({ sequence: updated });
}

export async function DELETE(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { user, error } = await session(true);
  if (error) return error;
  const { id } = await params;
  const exists = await prisma.sequence.findFirst({ where: { id, ownerId: user.id }, select: { id: true } });
  if (!exists) return NextResponse.json({ error: "Not found" }, { status: 404 });
  await prisma.sequence.update({ where: { id }, data: { status: "ARCHIVED" } });
  return NextResponse.json({ ok: true });
}
