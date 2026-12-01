"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BookOpenCheck, ClipboardList } from "lucide-react";

const TABS = [
  { href: "/mes-chantiers", label: "Mes chantiers", icon: ClipboardList },
  { href: "/process-intervention", label: "Process d’intervention", icon: BookOpenCheck },
];

/** Onglets de l'espace terrain : les chantiers et le process d'intervention. */
export function FieldNav() {
  const pathname = usePathname();
  return (
    <nav className="mx-auto flex max-w-2xl gap-1 px-4" aria-label="Espace terrain">
      {TABS.map((t) => {
        const active = pathname === t.href || pathname.startsWith(`${t.href}/`);
        return (
          <Link key={t.href} href={t.href} aria-current={active ? "page" : undefined}
            className={`flex items-center gap-1.5 border-b-2 px-3 py-2.5 text-sm font-medium ${active ? "border-gold-500 text-foreground" : "border-transparent text-muted-foreground hover:text-foreground"}`}>
            <t.icon className="h-4 w-4" /> {t.label}
          </Link>
        );
      })}
    </nav>
  );
}
