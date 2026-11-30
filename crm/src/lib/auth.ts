import NextAuth, { type DefaultSession } from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { PrismaAdapter } from "@auth/prisma-adapter";
import bcrypt from "bcryptjs";
import { z } from "zod";

import { prisma } from "@/lib/db";
import type { Role } from "@prisma/client";

declare module "next-auth" {
  interface Session {
    user: {
      id: string;
      role: Role;
    } & DefaultSession["user"];
  }
  interface User {
    role?: Role;
  }
}

/** Limitation des tentatives : au-delà de MAX_FAILURES échecs en WINDOW_MS pour une même adresse, la connexion est refusée. */
const MAX_FAILURES = 8;
const WINDOW_MS = 15 * 60_000;
/** Délai entre deux relectures du compte (désactivation, changement de rôle) pendant une session. */
const RECHECK_MS = 60_000;

async function recentFailures(email: string) {
  try {
    return await prisma.auditLog.count({
      where: { action: "auth.failed", entityType: "User", entityId: email, createdAt: { gte: new Date(Date.now() - WINDOW_MS) } },
    });
  } catch {
    return 0;
  }
}

function logFailure(email: string, reason: string) {
  prisma.auditLog
    .create({ data: { action: "auth.failed", entityType: "User", entityId: email, metadata: { reason } } })
    .catch(() => {});
}

const credentialsSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

export const {
  handlers,
  auth,
  signIn,
  signOut,
} = NextAuth({
  adapter: PrismaAdapter(prisma),
  // Session de 7 jours au plus ; le compte est de toute façon relu chaque minute (voir le callback jwt).
  session: { strategy: "jwt", maxAge: 7 * 24 * 60 * 60 },
  // Railway sert l'app derrière son proxy : l'hôte de la requête est celui du domaine public
  trustHost: true,
  pages: { signIn: "/login" },
  providers: [
    Credentials({
      name: "Credentials",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
      },
      async authorize(raw) {
        const parsed = credentialsSchema.safeParse(raw);
        if (!parsed.success) return null;
        const email = parsed.data.email.trim().toLowerCase();
        const { password } = parsed.data;

        if ((await recentFailures(email)) >= MAX_FAILURES) {
          logFailure(email, "locked");
          return null;
        }

        const user = await prisma.user.findFirst({ where: { email: { equals: email, mode: "insensitive" } } });
        if (!user || !user.hashedPassword || !user.isActive) {
          logFailure(email, "unknown-or-inactive");
          return null;
        }

        const ok = await bcrypt.compare(password, user.hashedPassword);
        if (!ok) {
          logFailure(email, "bad-password");
          return null;
        }

        // Touch last login (fire-and-forget)
        prisma.user
          .update({ where: { id: user.id }, data: { lastLoginAt: new Date() } })
          .catch(() => {});

        return {
          id: user.id,
          email: user.email,
          name: user.name,
          image: user.image,
          role: user.role,
        };
      },
    }),
  ],
  callbacks: {
    async jwt({ token, user }) {
      if (user) {
        token.uid = (user as { id: string }).id;
        token.role = (user as { role?: Role }).role;
        token.checkedAt = Date.now();
        return token;
      }
      // Révocation : un compte désactivé perd l'accès, un changement de rôle s'applique, sans attendre
      // l'expiration du jeton. Pas de requête en base dans le middleware (runtime edge) : il ne fait que
      // rediriger ; chaque page et chaque route d'API (runtime Node) refait la vérification.
      if (process.env.NEXT_RUNTIME === "nodejs" && token.uid && Date.now() - Number(token.checkedAt ?? 0) > RECHECK_MS) {
        try {
          const u = await prisma.user.findUnique({ where: { id: String(token.uid) }, select: { isActive: true, role: true } });
          if (!u || !u.isActive) return null;
          token.role = u.role;
          token.checkedAt = Date.now();
        } catch {
          /* base injoignable : on garde le jeton tel quel plutôt que de déconnecter tout le monde */
        }
      }
      return token;
    },
    async session({ session, token }) {
      if (token && session.user) {
        session.user.id = (token.uid as string) ?? session.user.id;
        session.user.role = (token.role as Role) ?? "SALES";
      }
      return session;
    },
  },
});
