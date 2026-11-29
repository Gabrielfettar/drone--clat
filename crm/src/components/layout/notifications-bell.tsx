"use client";

import * as React from "react";
import Link from "next/link";
import { Bell, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

type Item = { id: string; title: string; createdAt: string; leadId: string | null };
const KEY = "crm-notif-seen";

function ago(iso: string) {
  const m = Math.max(1, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (m < 60) return `il y a ${m} min`;
  const h = Math.round(m / 60);
  if (h < 24) return `il y a ${h} h`;
  return `il y a ${Math.round(h / 24)} j`;
}

export function NotificationsBell() {
  const [items, setItems] = React.useState<Item[]>([]);
  const [seen, setSeen] = React.useState(0);

  React.useEffect(() => {
    setSeen(Number(localStorage.getItem(KEY)) || 0);
    const load = () => fetch("/api/notifications").then((r) => (r.ok ? r.json() : [])).then(setItems).catch(() => {});
    load();
    const t = setInterval(load, 60_000);
    return () => clearInterval(t);
  }, []);

  const unread = items.filter((i) => new Date(i.createdAt).getTime() > seen).length;

  function open(open: boolean) {
    if (open && items.length) {
      const t = new Date(items[0].createdAt).getTime();
      localStorage.setItem(KEY, String(t));
      setSeen(t);
    }
  }

  return (
    <DropdownMenu onOpenChange={open}>
      <DropdownMenuTrigger asChild>
        <Button size="icon" variant="ghost" className="relative">
          <Bell className="h-4 w-4" />
          {unread > 0 && (
            <span className="absolute -top-0.5 -right-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-orange px-1 text-[10px] font-bold text-white">
              {unread > 9 ? "9+" : unread}
            </span>
          )}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-80">
        <DropdownMenuLabel>Leads entrants</DropdownMenuLabel>
        <DropdownMenuSeparator />
        {items.length === 0 ? (
          <p className="px-3 py-4 text-center text-xs text-muted-foreground">Aucun lead entrant pour le moment.</p>
        ) : (
          items.map((i) => (
            <DropdownMenuItem key={i.id} asChild>
              <Link href={i.leadId ? `/leads/${i.leadId}` : "/leads"} className="flex items-start gap-2 py-2">
                <UserPlus className="mt-0.5 h-4 w-4 shrink-0 text-orange" />
                <span className="flex-1 leading-snug">
                  <span className="block text-xs">{i.title}</span>
                  <span className="block text-[10px] text-muted-foreground">{ago(i.createdAt)}</span>
                </span>
              </Link>
            </DropdownMenuItem>
          ))
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
