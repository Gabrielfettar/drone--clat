import { NextResponse } from "next/server";
import { sharedFlag } from "@/lib/inbox-access";
import { auth } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { prisma } from "@/lib/db";
import { mergeConfigForSave, publicAccount } from "@/lib/mailbox";
import { firstZodError, mailboxSchema } from "@/lib/mailbox-schema";
import { mailboxInsights } from "@/lib/mailbox-insights";
import type { Role } from "@prisma/client";

export async function GET() {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!can(session.user.role as Role, "call.read")) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  // Normalize legacy TEAM mailboxes saved before the guardrails (no warm-up, never default)
  await prisma.outreachAccount.updateMany({
    where: { ownerId: session.user.id, kind: "TEAM", OR: [{ warmupMode: true }, { isDefault: true }] },
    data: { warmupMode: false, warmupStartedAt: null, isDefault: false },
  });
  const accounts = await prisma.outreachAccount.findMany({
    where: { ownerId: session.user.id, channel: "EMAIL" },
    orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }],
  });
  const { insights, network } = await mailboxInsights(accounts);
  return NextResponse.json({ accounts: accounts.map(publicAccount), insights, network });
}

export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!can(session.user.role as Role, "call.log")) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const parsed = mailboxSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: firstZodError(parsed.error) }, { status: 400 });
  if (!parsed.data.config.pass) return NextResponse.json({ error: "Mot de passe SMTP requis" }, { status: 400 });

  const ownerId = session.user.id;
  const isTeam = parsed.data.kind === "TEAM";
  const hasDefault = await prisma.outreachAccount.count({ where: { ownerId, channel: "EMAIL", isDefault: true, kind: "OUTREACH" } });
  const isDefault = !isTeam && (parsed.data.isDefault || hasDefault === 0);
  if (isDefault) await prisma.outreachAccount.updateMany({ where: { ownerId, channel: "EMAIL" }, data: { isDefault: false } });

  const account = await prisma.outreachAccount.create({
    data: {
      ...parsed.data,
      // Partager une boîte avec toute l'équipe : boîte d'équipe uniquement, décidé par un administrateur.
      shared: sharedFlag(parsed.data.kind, parsed.data.shared) && can(session.user.role as Role, "settings.write"),
      isDefault,
      warmupMode: isTeam ? false : parsed.data.warmupMode,
      warmupStartedAt: !isTeam && parsed.data.warmupMode ? new Date() : null,
      ownerId,
      channel: "EMAIL",
      provider: "smtp",
      config: mergeConfigForSave({}, parsed.data.config) as object,
    },
  });
  return NextResponse.json({ account: publicAccount(account) }, { status: 201 });
}
