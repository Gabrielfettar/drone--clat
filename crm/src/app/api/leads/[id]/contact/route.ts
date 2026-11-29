import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { auth } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { logAudit } from "@/lib/audit";
import { normalizeLinkedIn, normalizeWebsite, parseCompanyId } from "@/lib/contact-fields";
import { enrichCompanyFromPappers, pappersConfigured } from "@/lib/pappers";
import { findOrCreateCompany } from "@/lib/company-sync";
import type { Prisma, Role } from "@prisma/client";

const str = z.string().max(500).optional();
const schema = z.object({
  firstName: str, lastName: str, jobTitle: str, companyName: str,
  email: str, phone: str, linkedinUrl: str, website: str, siren: str,
});

/** Edits a lead's identity & contact details (fields forgotten at import / detection). */
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });
  const role = session.user.role as Role;
  if (!can(role, "lead.update")) return NextResponse.json({ error: "Accès refusé" }, { status: 403 });
  const { id } = await params;
  const lead = await prisma.lead.findFirst({
    where: { id, ...(role === "SALES" ? { ownerId: session.user.id } : {}) },
    select: { id: true, email: true, siren: true, companyId: true, linkedinUrl: true },
  });
  if (!lead) return NextResponse.json({ error: "Prospect introuvable" }, { status: 404 });
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Requête invalide" }, { status: 400 });
  const b = parsed.data;

  const data: Prisma.LeadUpdateInput = {};
  const errors: string[] = [];
  const text = (v: string | undefined) => (v === undefined ? undefined : v.trim() || null);
  if (b.firstName !== undefined) { if (!b.firstName.trim()) errors.push("Prénom requis"); else data.firstName = b.firstName.trim(); }
  if (b.lastName !== undefined) data.lastName = b.lastName.trim() || "—";
  if (b.jobTitle !== undefined) data.jobTitle = text(b.jobTitle);
  if (b.companyName !== undefined) data.companyName = text(b.companyName);
  if (b.phone !== undefined) data.phone = text(b.phone);
  if (b.email !== undefined) {
    const email = b.email.trim().toLowerCase();
    if (email && !z.string().email().safeParse(email).success) errors.push("Email invalide");
    else data.email = email || null;
  }
  if (b.linkedinUrl !== undefined) {
    const url = normalizeLinkedIn(b.linkedinUrl);
    if (url === undefined) errors.push("Lien LinkedIn invalide (attendu : linkedin.com/in/…)");
    else { data.linkedinUrl = url; data.linkedinCheckedAt = new Date(); }
  }
  if (b.website !== undefined) {
    const url = normalizeWebsite(b.website);
    if (url === undefined) errors.push("Site web invalide");
    else data.website = url;
  }
  let sirenChanged = false;
  if (b.siren !== undefined) {
    const ids = parseCompanyId(b.siren);
    if (ids === undefined) errors.push("SIREN/SIRET invalide : colle le n° (9 ou 14 chiffres) ou le lien Pappers");
    else { data.siren = ids?.siren ?? null; data.siret = ids?.siret ?? null; sirenChanged = (ids?.siren ?? null) !== lead.siren; }
  }
  if (errors.length) return NextResponse.json({ error: errors.join(" · ") }, { status: 400 });

  const updated = await prisma.lead.update({ where: { id }, data });
  const notes: string[] = [];

  // New email → past emails from that address now feed this lead's context
  if (data.email && data.email !== lead.email) {
    const linked = await prisma.inboxMessage.updateMany({
      where: { leadId: null, isWarmup: false, OR: [{ fromEmail: data.email as string }, { toEmail: { contains: data.email as string } }] },
      data: { leadId: id },
    });
    if (linked.count) notes.push(`${linked.count} email(s) existant(s) rattaché(s) à la fiche`);
    const dupes = await prisma.lead.count({ where: { email: data.email as string, id: { not: id } } });
    if (dupes) notes.push(`attention : ${dupes} autre(s) fiche(s) avec cet email`);
  }
  // New SIREN → set it on the company (created from the name if missing) and refresh its Pappers data
  if (sirenChanged && updated.siren) {
    let companyId = updated.companyId;
    if (!companyId && updated.companyName) {
      companyId = (await findOrCreateCompany(updated.companyName, { city: updated.city ?? null, ownerId: session.user.id }))?.id ?? null;
      if (companyId) await prisma.lead.update({ where: { id }, data: { companyId } });
    }
    if (companyId) {
      // pappersAt = null invalidates the 30-day cache so the new SIREN is fetched
      await prisma.company.update({ where: { id: companyId }, data: { siren: updated.siren, siret: updated.siret, pappersAt: null } });
      if (pappersConfigured()) {
        const p = await enrichCompanyFromPappers(companyId).catch(() => null);
        if (p) notes.push("données Pappers mises à jour");
      }
    }
  }

  const changed = Object.keys(data).filter((k) => k !== "linkedinCheckedAt");
  await prisma.activity.create({
    data: { type: "SYSTEM", title: "Coordonnées mises à jour", description: changed.join(", "), leadId: id, userId: session.user.id },
  });
  await logAudit({ userId: session.user.id, action: "lead.contact.update", entityType: "Lead", entityId: id, metadata: { fields: changed } });
  return NextResponse.json({ ok: true, notes });
}
