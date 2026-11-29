import { redirect } from "next/navigation";
import { ShieldCheck } from "lucide-react";
import { auth } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { prisma } from "@/lib/db";
import { Card, CardContent } from "@/components/ui/card";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { fromNow, initialsOf } from "@/lib/utils";
import type { Role } from "@prisma/client";

export default async function AuditLogsPage() {
  const session = await auth();
  const role = session?.user?.role as Role | undefined;
  if (!can(role, "audit.read")) redirect("/dashboard");

  let logs: any[] = [];
  try {
    logs = await prisma.auditLog.findMany({
      orderBy: { createdAt: "desc" },
      take: 200,
      include: { user: { select: { name: true, email: true, image: true, role: true } } },
    });
  } catch {
    logs = [];
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-semibold tracking-tight">Audit logs</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Toutes les actions sensibles tracées pour la sécurité et la conformité
        </p>
      </div>

      <Card>
        <CardContent className="p-0">
          {logs.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 text-center">
              <ShieldCheck className="mb-3 h-10 w-10 text-muted-foreground" />
              <p className="font-medium">Aucun événement journalisé</p>
              <p className="mt-1 text-sm text-muted-foreground">Les actions sensibles apparaîtront ici.</p>
            </div>
          ) : (
            <div className="divide-y divide-black/5">
              {logs.map((log) => (
                <div key={log.id} className="flex items-start gap-3 px-4 py-3 text-sm">
                  <Avatar className="h-7 w-7 mt-0.5">
                    {log.user?.image && <AvatarImage src={log.user.image} />}
                    <AvatarFallback className="text-[10px] bg-secondary">
                      {initialsOf(log.user?.name ?? log.user?.email)}
                    </AvatarFallback>
                  </Avatar>
                  <div className="flex-1 min-w-0">
                    <p className="flex flex-wrap items-center gap-1.5 text-xs">
                      <span className="font-medium">{log.user?.name ?? log.user?.email ?? "Système"}</span>
                      <span className="text-muted-foreground">·</span>
                      <code className="rounded bg-black/[0.04] px-1.5 py-0.5 text-[10px] text-gold-600">
                        {log.action}
                      </code>
                      {log.entityType && (
                        <span className="text-muted-foreground">
                          → {log.entityType}{log.entityId ? `#${log.entityId.slice(0, 6)}` : ""}
                        </span>
                      )}
                    </p>
                    {log.metadata && (
                      <pre className="mt-1 truncate text-[10px] text-muted-foreground">
                        {JSON.stringify(log.metadata).slice(0, 200)}
                      </pre>
                    )}
                  </div>
                  <span className="whitespace-nowrap text-[11px] text-muted-foreground">
                    {fromNow(log.createdAt)}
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
