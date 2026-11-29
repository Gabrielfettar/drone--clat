"use client";
import * as React from "react";
import Link from "next/link";
import { useRouter, usePathname } from "next/navigation";
import { signOut } from "next-auth/react";
import { Search, Plus, LogOut, User as UserIcon, Settings, Sparkles } from "lucide-react";
import { NotificationsBell } from "@/components/layout/notifications-bell";
import { Logo } from "@/components/brand/logo";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { initialsOf } from "@/lib/utils";
import { can, ROLE_BADGE_CLASS, ROLE_LABELS } from "@/lib/permissions";
import type { Role } from "@prisma/client";

export function Topbar({
  user,
}: {
  user: { name?: string | null; email?: string | null; image?: string | null; role: Role };
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [query, setQuery] = React.useState("");

  const onSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!query.trim()) return;
    router.push(`/leads?q=${encodeURIComponent(query.trim())}`);
  };

  const breadcrumb = pathname.split("/").filter(Boolean).slice(0, 2).join(" / ") || "dashboard";

  return (
    <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-black/10 bg-card/70 backdrop-blur-2xl px-4">
      <Link href="/dashboard" className="md:hidden">
        <Logo size={22} />
      </Link>
      <div className="hidden md:flex items-center gap-2 text-xs text-muted-foreground">
        <span className="capitalize">{breadcrumb}</span>
      </div>
      <form onSubmit={onSubmit} className="ml-auto flex-1 md:flex-none md:w-96">
        <div className="relative">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Rechercher prospects, entreprises, opportunités…"
            className="pl-9 pr-12 h-9"
          />
          <kbd className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 inline-flex h-5 select-none items-center gap-1 rounded border border-black/10 bg-black/5 px-1.5 font-mono text-[10px] text-muted-foreground">
            ⌘K
          </kbd>
        </div>
      </form>

      <div className="flex items-center gap-2">
        <Button asChild size="sm" variant="secondary" className="hidden md:inline-flex">
          <Link href="/leads/new">
            <Plus className="h-4 w-4" />
            Nouveau prospect
          </Link>
        </Button>
        <NotificationsBell />

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button className="flex items-center gap-2 rounded-lg px-1.5 py-1 hover:bg-black/5 transition-colors">
              <Avatar className="h-7 w-7">
                {user.image && <AvatarImage src={user.image} alt={user.name ?? ""} />}
                <AvatarFallback className="bg-gold-500/10 text-gold-600">
                  {initialsOf(user.name ?? user.email ?? "?")}
                </AvatarFallback>
              </Avatar>
              <div className="hidden md:flex flex-col items-start leading-tight">
                <span className="text-xs font-medium">{user.name ?? user.email}</span>
                <span className={`text-[10px] px-1.5 py-px rounded ${ROLE_BADGE_CLASS[user.role]}`}>
                  {ROLE_LABELS[user.role]}
                </span>
              </div>
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56">
            <DropdownMenuLabel>
              <div className="flex flex-col">
                <span className="text-sm font-medium">{user.name ?? "Compte"}</span>
                <span className="text-xs text-muted-foreground">{user.email}</span>
              </div>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            {can(user.role, "intervention.read") && <DropdownMenuItem asChild><Link href="/interventions">Chantiers</Link></DropdownMenuItem>}
            <DropdownMenuItem asChild>
              <Link href="/settings"><UserIcon className="h-4 w-4" /> Profil</Link>
            </DropdownMenuItem>
            <DropdownMenuItem asChild>
              <Link href="/settings"><Settings className="h-4 w-4" /> Réglages</Link>
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => signOut({ callbackUrl: "/login" })}>
              <LogOut className="h-4 w-4" /> Sign out
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  );
}
