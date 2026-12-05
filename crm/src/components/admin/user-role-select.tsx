"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { ROLE_LABELS } from "@/lib/permissions";
import type { Role } from "@prisma/client";

const ROLES: Role[] = ["SUPER_ADMIN", "ADMIN", "SALES", "SECRETARY", "OPERATOR", "FIELD", "VIEW_ONLY"];

export function UserRoleSelect({
  userId,
  current,
  canWrite,
}: {
  userId: string;
  current: Role;
  canWrite: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = React.useState(false);

  async function update(role: string) {
    if (role === current) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/users/${userId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ role }),
      });
      if (!res.ok) throw new Error();
      toast.success("Rôle mis à jour");
      router.refresh();
    } catch {
      toast.error("Erreur");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Select value={current} onValueChange={update} disabled={!canWrite || busy}>
      <SelectTrigger className="h-7 w-[150px] text-xs">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {(ROLES.includes(current) ? ROLES : [...ROLES, current]).map((r) => (
          <SelectItem key={r} value={r}>{ROLE_LABELS[r]}</SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
