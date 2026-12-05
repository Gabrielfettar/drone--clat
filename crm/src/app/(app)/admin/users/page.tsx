import { redirect } from "next/navigation";
import { Plus, Mail, UserCog } from "lucide-react";
import { auth } from "@/lib/auth";
import { can, ROLE_LABELS, ROLE_BADGE_CLASS } from "@/lib/permissions";
import { prisma } from "@/lib/db";
import { Card, CardContent } from "@/components/ui/card";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { CreateUserButton } from "@/components/admin/create-user-dialog";
import { UserRoleSelect } from "@/components/admin/user-role-select";
import { fromNow, initialsOf } from "@/lib/utils";
import type { Role } from "@prisma/client";

export default async function AdminUsersPage() {
  const session = await auth();
  const role = session?.user?.role as Role | undefined;
  if (!can(role, "user.read")) redirect("/dashboard");

  let users: any[] = [];
  try {
    users = await prisma.user.findMany({
      orderBy: { createdAt: "desc" },
      select: {
        id: true, name: true, email: true, image: true, role: true,
        title: true, isActive: true, lastLoginAt: true, createdAt: true,
        _count: { select: { ownedLeads: true, ownedDeals: true } },
      },
    });
  } catch {
    users = [];
  }

  return (
    <div className="space-y-6">
      <div className="flex items-end justify-between">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight">Utilisateurs</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Gestion des comptes, rôles et permissions
          </p>
        </div>
        <CreateUserButton canCreate={can(role, "user.write")} />
      </div>

      <Card>
        <CardContent className="p-0">
          {users.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 text-center">
              <UserCog className="mb-3 h-10 w-10 text-muted-foreground" />
              <p className="font-medium">Pas encore d'utilisateurs</p>
              <p className="mt-1 text-sm text-muted-foreground">
                Crée le premier compte avec la commande seed ou ajoute-le manuellement.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-black/5">
              {users.map((u) => (
                <div key={u.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                  <Avatar className="h-9 w-9">
                    {u.image && <AvatarImage src={u.image} />}
                    <AvatarFallback className="bg-secondary text-xs">{initialsOf(u.name)}</AvatarFallback>
                  </Avatar>
                  <div className="flex-1 min-w-0">
                    <p className="truncate text-sm font-medium">{u.name ?? "—"}</p>
                    <p className="flex items-center gap-1.5 truncate text-xs text-muted-foreground">
                      <Mail className="h-3 w-3" />
                      {u.email}
                    </p>
                  </div>
                  <div className="hidden text-xs text-muted-foreground md:block">
                    <p>{u._count.ownedLeads} leads · {u._count.ownedDeals} deals</p>
                    <p>Last login {u.lastLoginAt ? fromNow(u.lastLoginAt) : "—"}</p>
                  </div>
                  <UserRoleSelect userId={u.id} current={u.role} canWrite={can(role, "user.write") && u.role !== "CLIENT"} />
                  <span className={`rounded-md px-2 py-0.5 text-[10px] font-medium ${u.isActive ? "bg-emerald-500/15 text-emerald-700 ring-1 ring-emerald-500/30" : "bg-zinc-500/15 text-zinc-300 ring-1 ring-zinc-500/30"}`}>
                    {u.isActive ? "Active" : "Disabled"}
                  </span>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
