import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { prisma } from "@/lib/db";
import { mergeConfigForSave, publicAccount } from "@/lib/mailbox";
import { firstZodError, mailboxUpdateSchema } from "@/lib/mailbox-schema";
import type { Role } from "@prisma/client";
import { sharedFlag } from "@/lib/inbox-access";

async function ownedAccount(id: string) {
  const session = await auth();
  if (!session?.user) return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  if (!can(session.user.role as Role, "call.log")) return { error: NextResponse.json({ error: "Forbidden" }, { status: 403 }) };
  const account = await prisma.outreachAccount.findFirst({ where: { id, ownerId: session.user.id } });
  if (!account) return { error: NextResponse.json({ error: "Not found" }, { status: 404 }) };
  return { account, role: session.user.role as Role };
}

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { account, role, error } = await ownedAccount(id);
  if (error) return error;
  const parsed = mailboxUpdateSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: firstZodError(parsed.error) }, { status: 400 });

  const { config, shared, ...rest } = parsed.data;
  const kindAfter = rest.kind ?? account.kind;
  // Partage : boîte d'équipe uniquement, décidé par un administrateur ; une boîte qui redevient « prospection » n'est plus partagée.
  const sharedData = kindAfter !== "TEAM" ? { shared: false } : shared !== undefined && can(role!, "settings.write") ? { shared: sharedFlag(kindAfter, shared) } : {};
  const becomesTeam = rest.kind === "TEAM";
  if (rest.isDefault && !becomesTeam) {
    await prisma.outreachAccount.updateMany({ where: { ownerId: account.ownerId, channel: account.channel, id: { not: id } }, data: { isDefault: false } });
  }
  const updated = await prisma.outreachAccount.update({
    where: { id },
    data: {
      ...rest,
      ...sharedData,
      // A TEAM mailbox never warms up and is never a campaign sender.
      ...(becomesTeam ? { warmupMode: false, warmupStartedAt: null, isDefault: false } : {}),
      // Turning warm-up on (again) restarts the progressive ramp; turning it off clears it.
      ...(rest.warmupMode === true && !account.warmupMode && !becomesTeam ? { warmupStartedAt: new Date() } : {}),
      ...(rest.warmupMode === false ? { warmupStartedAt: null } : {}),
      ...(config ? { config: mergeConfigForSave(account.config, config) as object, smtpStatus: null, imapStatus: null } : {}),
    },
  });
  return NextResponse.json({ account: publicAccount(updated) });
}

export async function DELETE(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { error } = await ownedAccount(id);
  if (error) return error;
  await prisma.outreachAccount.delete({ where: { id } });
  return NextResponse.json({ ok: true });
}
