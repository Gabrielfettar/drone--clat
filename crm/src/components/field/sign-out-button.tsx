"use client";
import { signOut } from "next-auth/react";
import { LogOut } from "lucide-react";

export function SignOutButton() {
  return (
    <button onClick={() => signOut({ callbackUrl: "/login" })} className="flex items-center gap-1.5 rounded-md px-2 py-1 text-xs text-muted-foreground hover:bg-black/[0.04] hover:text-foreground">
      <LogOut className="h-3.5 w-3.5" /> Déconnexion
    </button>
  );
}
