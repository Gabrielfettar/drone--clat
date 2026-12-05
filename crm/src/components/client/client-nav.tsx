"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { FileText, Home, MessageCircle } from "lucide-react";

const TABS = [
  { href: "/espace-client", label: "Mon suivi", icon: Home },
  { href: "/espace-client/documents", label: "Documents", icon: FileText },
  { href: "/espace-client/messages", label: "Messages", icon: MessageCircle },
];

export function ClientNav({ unread }: { unread?: boolean }) {
  const pathname = usePathname();
  return (
    <nav className="mx-auto flex max-w-3xl gap-1 overflow-x-auto px-4" aria-label="Espace client">
      {TABS.map((t) => {
        const active = t.href === "/espace-client" ? pathname === t.href : pathname.startsWith(t.href);
        return (
          <Link key={t.href} href={t.href} aria-current={active ? "page" : undefined}
            className={`flex items-center gap-1.5 whitespace-nowrap border-b-2 px-3 py-2.5 text-sm font-medium ${active ? "border-gold-500 text-foreground" : "border-transparent text-muted-foreground hover:text-foreground"}`}>
            <t.icon className="h-4 w-4" /> {t.label}{t.href.endsWith("messages") && unread && <span className="h-1.5 w-1.5 rounded-full bg-gold-500" />}
          </Link>
        );
      })}
    </nav>
  );
}
