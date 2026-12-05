"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  Users,
  Building2,
  GitBranch,
  Phone,
  PhoneCall,
  Mail,
  BarChart3,
  CheckSquare,
  CalendarDays,
  Plane,
  UserCog,
  Plug,
  Settings,
  ShieldCheck,
  Headphones,
  Megaphone,
  Inbox,
  HardHat,
  ClipboardList,
  BookOpenCheck,
  Calculator,
  Star,
  FileText,
  Zap,
  Target,
  FileCheck2,
  ClipboardCheck,
  LayoutGrid,
} from "lucide-react";
import { Logo } from "@/components/brand/logo";
import { cn } from "@/lib/utils";
import type { Role } from "@prisma/client";
import { can } from "@/lib/permissions";

type NavItem = {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: string;
  permission?: Parameters<typeof can>[1];
  section: "Au quotidien" | "Commercial" | "Terrain & suivi" | "Admin";
};

const NAV: NavItem[] = [
  { section: "Au quotidien",  href: "/dashboard",  label: "Vue d’ensemble", icon: LayoutDashboard },
  { section: "Au quotidien",  href: "/secretariat", label: "Secrétariat", icon: ClipboardCheck, permission: "desk.read" },
  { section: "Au quotidien",  href: "/tasks",      label: "Tâches",       icon: CheckSquare, permission: "task.read" },
  { section: "Au quotidien",  href: "/calendar",   label: "Agenda équipe", icon: CalendarDays, permission: "appointment.read.all" },
  { section: "Commercial", href: "/leads",     label: "Prospects & clients", icon: Users, permission: "lead.read.assigned" },
  { section: "Commercial", href: "/companies", label: "Entreprises",  icon: Building2,   permission: "company.read" },
  { section: "Commercial", href: "/pipeline",  label: "Pipeline", icon: GitBranch, permission: "deal.read" },
  { section: "Commercial", href: "/quotes",    label: "Devis", icon: FileText, permission: "quote.read" },
  { section: "Commercial", href: "/settings/couts", label: "Coûts de revient", icon: Calculator, permission: "quote.write" },
  { section: "Commercial", href: "/meta",      label: "Campagnes Meta", icon: Target, permission: "analytics.read" },
  { section: "Terrain & suivi", href: "/interventions", label: "Chantiers",  icon: Plane,       permission: "intervention.read" },
  { section: "Terrain & suivi", href: "/conformite", label: "Conformité & flotte", icon: FileCheck2, permission: "compliance.read" },
  { section: "Terrain & suivi", href: "/team",       label: "Équipes terrain", icon: HardHat, permission: "team.manage" },
  { section: "Terrain & suivi", href: "/mes-chantiers", label: "Mes chantiers", icon: ClipboardList, permission: "intervention.self" },
  { section: "Terrain & suivi", href: "/process-intervention", label: "Process d’intervention", icon: BookOpenCheck, permission: "intervention.self" },
  { section: "Terrain & suivi", href: "/calls",      label: "Appels",       icon: Phone,       permission: "call.read" },
  { section: "Terrain & suivi", href: "/sequences",  label: "Campagnes email", icon: Megaphone, permission: "call.log" },
  { section: "Terrain & suivi", href: "/inbox",      label: "Boîte de réception", icon: Inbox, permission: "call.log" },
  { section: "Terrain & suivi", href: "/settings/outreach", label: "Boîtes mail", icon: Mail, permission: "call.log" },
  { section: "Terrain & suivi", href: "/settings/telephonie", label: "Téléphonie", icon: PhoneCall, permission: "voice.configure" },
  { section: "Terrain & suivi", href: "/analytics",  label: "Analyses",     icon: BarChart3,   permission: "analytics.read" },
  { section: "Admin",      href: "/automations", label: "Automatisations", icon: Zap, permission: "automation.read" },
  { section: "Admin",      href: "/admin/espaces", label: "Espaces & accès", icon: LayoutGrid, permission: "user.read" },
  { section: "Admin",      href: "/admin/users", label: "Utilisateurs", icon: UserCog,     permission: "user.read" },
  { section: "Admin",      href: "/settings/integrations", label: "Intégrations", icon: Plug, permission: "settings.write" },
  { section: "Admin",      href: "/settings/avis", label: "Avis Google", icon: Star, permission: "settings.write" },
  { section: "Admin",      href: "/admin/audit", label: "Journal",      icon: ShieldCheck, permission: "audit.read" },
  { section: "Admin",      href: "/settings",    label: "Réglages",     icon: Settings },
];

const SECTIONS: NavItem["section"][] = ["Au quotidien", "Commercial", "Terrain & suivi", "Admin"];

export function Sidebar({ role }: { role?: Role }) {
  const pathname = usePathname();
  const visible = NAV.filter((n) => !n.permission || can(role, n.permission));
  const activeHref = visible
    .filter((n) => pathname === n.href || pathname.startsWith(n.href + "/"))
    .sort((a, b) => b.href.length - a.href.length)[0]?.href;

  return (
    <aside className="hidden md:flex w-64 flex-col border-r border-border bg-card/80 backdrop-blur-2xl">
      <div className="p-5">
        <Link href="/dashboard">
          <Logo />
        </Link>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 pb-4 scrollbar-thin">
        {SECTIONS.map((section) => {
          const items = visible.filter((n) => n.section === section);
          if (!items.length) return null;
          return (
            <div key={section} className="mb-4">
              <div className="px-3 mb-2 text-[10px] uppercase tracking-[0.18em] text-muted-foreground/70">
                {section}
              </div>
              <ul className="space-y-0.5">
                {items.map((item) => {
                  const active = item.href === activeHref;
                  const Icon = item.icon;
                  return (
                    <li key={item.href}>
                      <Link
                        href={item.href}
                        className={cn(
                          "group relative flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors",
                          active
                            ? "bg-black/10 text-foreground"
                            : "text-muted-foreground hover:text-foreground hover:bg-black/[0.05]"
                        )}
                      >
                        {active && (
                          <span className="absolute left-0 top-1/2 -translate-y-1/2 h-5 w-0.5 rounded-r bg-gold-gradient" />
                        )}
                        <Icon className={cn("h-4 w-4", active ? "text-gold-500" : "")} />
                        <span className="flex-1">{item.label}</span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </nav>

      <div className="m-3 mt-0 rounded-xl border border-gold-500/15 bg-gradient-to-br from-gold-500/[0.06] to-transparent p-4">
        <div className="flex items-center gap-2">
          <div className="rounded-lg bg-gold-500/15 p-2">
            <Headphones className="h-4 w-4 text-gold-600" />
          </div>
          <div>
            <p className="text-xs font-semibold">Équipe Drone Éclat</p>
            <p className="text-[11px] text-muted-foreground">Pilotage commercial</p>
          </div>
        </div>
        <p className="mt-2 text-[11px] leading-snug text-muted-foreground">
          Demandes, devis, chantiers : tout le suivi au même endroit.
        </p>
      </div>
    </aside>
  );
}
