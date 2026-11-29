import { PrismaClient } from "@prisma/client";
import { seed } from "./seed";

const prisma = new PrismaClient();

/** Lancé à chaque démarrage sur Railway : crée les comptes définis par variables s'ils n'existent pas. */
async function main() {
  const before = await prisma.user.count();
  const r = await seed();
  if (!before && !r.created) console.warn("Aucun utilisateur : définis ADMIN_EMAIL et ADMIN_PASSWORD dans Railway puis redéploie.");
  else console.log(`Comptes prêts (${before + r.created} utilisateur(s)).`);
}

main().catch((error) => { console.error(error); process.exit(1); }).finally(async () => prisma.$disconnect());
