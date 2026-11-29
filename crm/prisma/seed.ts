import { PrismaClient, type Role } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();

/**
 * Comptes initiaux, définis UNIQUEMENT par variables d'environnement (le dépôt est public :
 * aucun mot de passe n'est écrit dans le code).
 *   ADMIN_EMAIL, ADMIN_PASSWORD, ADMIN_NAME   → compte super-admin
 *   TEAM_USERS = "Prénom:email:ROLE,Prénom:email:ROLE"  (ROLE = ADMIN | SALES | OPERATOR | VIEW_ONLY)
 *   TEAM_PASSWORD → mot de passe provisoire des comptes de TEAM_USERS (à changer à la 1re connexion)
 * Un compte existant n'est jamais écrasé (mot de passe conservé).
 */
type Seeded = { email: string; name: string; role: Role; password: string };

function teamFromEnv(): Seeded[] {
  const out: Seeded[] = [];
  const adminEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const adminPassword = process.env.ADMIN_PASSWORD ?? "";
  if (adminEmail && adminPassword.length >= 10) out.push({ email: adminEmail, name: process.env.ADMIN_NAME || "Administrateur", role: "SUPER_ADMIN", password: adminPassword });
  else if (adminEmail) console.warn("ADMIN_PASSWORD doit faire au moins 10 caractères : compte admin non créé.");
  const teamPassword = process.env.TEAM_PASSWORD ?? "";
  for (const entry of (process.env.TEAM_USERS ?? "").split(",").map((s) => s.trim()).filter(Boolean)) {
    const [name, email, role = "SALES"] = entry.split(":").map((s) => s.trim());
    if (!email?.includes("@") || teamPassword.length < 10) continue;
    if (!["ADMIN", "SALES", "OPERATOR", "VIEW_ONLY"].includes(role)) continue;
    out.push({ email: email.toLowerCase(), name, role: role as Role, password: teamPassword });
  }
  return out;
}

export async function seed() {
  const team = teamFromEnv();
  let created = 0;
  for (const u of team) {
    const exists = await prisma.user.findUnique({ where: { email: u.email }, select: { id: true } });
    if (exists) continue;
    await prisma.user.create({ data: { email: u.email, name: u.name, role: u.role, hashedPassword: await bcrypt.hash(u.password, 12), isActive: true } });
    created += 1;
  }
  return { created, configured: team.length };
}

async function main() {
  const r = await seed();
  console.log(`Comptes : ${r.created} créé(s) sur ${r.configured} défini(s) dans les variables d'environnement.`);
}

const isDirectRun = process.argv[1]?.replace(/\\/g, "/").endsWith("prisma/seed.ts");
if (isDirectRun) {
  main().catch((error) => { console.error(error); process.exit(1); }).finally(async () => prisma.$disconnect());
}
