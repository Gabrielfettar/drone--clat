"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const TABS = [
  { href: "/conformite", label: "Vue d’ensemble" },
  { href: "/conformite/entreprise", label: "Entreprise" },
  { href: "/conformite/pilotes", label: "Pilotes & prestataires" },
  { href: "/conformite/drones", label: "Flotte de drones" },
  { href: "/conformite/documents", label: "Tous les documents" },
];

export function ComplianceNav({ pending }: { pending: number }) {
  const pathname = usePathname();
  return (
    <nav className="flex gap-1 overflow-x-auto border-b border-black/5 scrollbar-thin" aria-label="Conformité">
      {TABS.map((t) => {
        const active = t.href === "/conformite" ? pathname === t.href : pathname === t.href || pathname.startsWith(`${t.href}/`);
        return (
          <Link key={t.href} href={t.href} aria-current={active ? "page" : undefined}
            className={`whitespace-nowrap border-b-2 px-3 py-2.5 text-sm font-medium ${active ? "border-gold-500 text-foreground" : "border-transparent text-muted-foreground hover:text-foreground"}`}>
            {t.label}
            {t.href === "/conformite/documents" && pending > 0 && <span className="ml-1.5 rounded-full bg-sky-500 px-1.5 py-0.5 text-[10px] text-white">{pending}</span>}
          </Link>
        );
      })}
    </nav>
  );
}
