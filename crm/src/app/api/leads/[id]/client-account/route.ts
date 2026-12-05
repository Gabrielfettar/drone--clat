import { NextResponse } from "next/server";
import { randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { logAudit } from "@/lib/audit";
import { apiBody, apiHandler, ApiError } from "@/lib/api-helpers";
import { requireUser } from "@/lib/session-guard";
import { leadScope } from "@/lib/lead-access";

/** Mot de passe lisible (sans 0/O, 1/l) de 14 caractères. */
function generatePassword() {
  const alphabet = "ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789";
  const bytes = randomBytes(14);
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join("");
}

const body = z.object({ action: z.enum(["create", "reset", "disable", "enable"]), email: z.string().trim().toLowerCase().email().max(200).optional() }).strict();

/**
 * Compte de l'espace client, créé depuis la fiche : identifiant = e-mail du client,
 * mot de passe généré et montré une seule fois à la personne qui le crée (à transmettre au client).
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return apiHandler(async () => {
    const me = await requireUser("client.invite");
    const { id } = await params;
    const scope = leadScope(me.role, me.id);
    const lead = scope ? await prisma.lead.findFirst({ where: { id, ...scope }, select: { id: true, firstName: true, lastName: true, email: true, phone: true, clientAccount: { select: { id: true, email: true, isActive: true } } } }) : null;
    if (!lead) throw new ApiError("Fiche introuvable", 404);
    const b = body.parse(await apiBody(req));

    if (b.action === "create") {
      if (lead.clientAccount) throw new ApiError("Ce client a déjà un accès", 409);
      const email = b.email ?? lead.email?.trim().toLowerCase();
      if (!email) throw new ApiError("Ajoutez l'e-mail du client sur la fiche");
      const taken = await prisma.user.findFirst({ where: { email: { equals: email, mode: "insensitive" } }, select: { id: true } });
      if (taken) throw new ApiError("Cet e-mail a déjà un compte dans l'application", 409);
      const password = generatePassword();
      const user = await prisma.user.create({ data: { email, name: `${lead.firstName} ${lead.lastName}`.trim(), phone: lead.phone, role: "CLIENT", clientLeadId: lead.id, hashedPassword: await bcrypt.hash(password, 10) }, select: { id: true, email: true } });
      await prisma.activity.create({ data: { type: "SYSTEM", title: "Accès à l'espace client créé", leadId: lead.id, userId: me.id } });
      await logAudit({ userId: me.id, action: "client.account.create", entityType: "User", entityId: user.id, metadata: { leadId: lead.id } });
      return NextResponse.json({ email: user.email, password }, { status: 201 });
    }
    if (!lead.clientAccount) throw new ApiError("Ce client n'a pas encore d'accès", 404);
    const accountId = lead.clientAccount.id;
    if (b.action === "reset") {
      const password = generatePassword();
      await prisma.user.update({ where: { id: accountId }, data: { hashedPassword: await bcrypt.hash(password, 10), isActive: true } });
      await logAudit({ userId: me.id, action: "client.account.reset", entityType: "User", entityId: accountId });
      return NextResponse.json({ email: lead.clientAccount.email, password });
    }
    await prisma.user.update({ where: { id: accountId }, data: { isActive: b.action === "enable" } });
    await logAudit({ userId: me.id, action: `client.account.${b.action}`, entityType: "User", entityId: accountId });
    return NextResponse.json({ ok: true });
  });
}
