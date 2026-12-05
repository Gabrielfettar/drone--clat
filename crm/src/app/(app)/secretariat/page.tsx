import Link from "next/link";
import { redirect } from "next/navigation";
import { CalendarClock, CheckSquare, CloudRain, FileClock, FileSearch, Inbox, MessageCircle, Plane, Send } from "lucide-react";
import { prisma } from "@/lib/db";
import { auth } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { readinessOf } from "@/lib/compliance";
import { CLIENT_CHANNEL } from "@/lib/client-space";
import { INTERVENTION_STATUS_META } from "@/lib/constants";
import type { Role } from "@prisma/client";

export const dynamic = "force-dynamic";

const time = (d: Date) => d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Paris" });
const day = (d: Date) => d.toLocaleDateString("fr-FR", { weekday: "short", day: "numeric", month: "short", timeZone: "Europe/Paris" });

function Block({ title, icon: Icon, count, href, children, empty }: { title: string; icon: React.ComponentType<{ className?: string }>; count: number; href?: string; children: React.ReactNode; empty: string }) {
  return (
    <section className="flex flex-col rounded-2xl border border-black/5 bg-card">
      <header className="flex items-center justify-between gap-2 border-b border-black/5 px-4 py-3">
        <h2 className="flex items-center gap-2 text-sm font-semibold"><Icon className="h-4 w-4 text-gold-500" /> {title}</h2>
        <span className={`rounded-full px-2 py-0.5 text-xs ${count ? "bg-navy-900 text-white" : "bg-black/[0.04] text-muted-foreground"}`}>{count}</span>
      </header>
      <div className="flex-1 divide-y divide-black/5">{count ? children : <p className="px-4 py-5 text-sm text-muted-foreground">{empty}</p>}</div>
      {href && <Link href={href} className="border-t border-black/5 px-4 py-2 text-xs text-sky-700 hover:underline">Tout voir</Link>}
    </section>
  );
}

/** Bureau du secrétariat : tout ce qui demande une action aujourd'hui, au même endroit. */
export default async function SecretariatPage() {
  const session = await auth();
  const role = session?.user?.role as Role | undefined;
  if (!can(role, "desk.read")) redirect("/dashboard");
  const now = new Date();
  // Fenêtre « aujourd'hui et demain » : depuis 6 h en arrière jusqu'à 42 h devant (pas de calcul de fuseau)
  const start = new Date(now.getTime() - 6 * 3600_000);
  const in2days = new Date(now.getTime() + 42 * 3600_000);

  const [soon, toPlan, staleQuotes, newLeads, pendingDocs, expiring, myTasks, clientNotes] = await Promise.all([
    prisma.intervention.findMany({ where: { scheduledAt: { gte: start, lt: in2days }, status: { in: ["SCHEDULED", "IN_PROGRESS", "WEATHER_HOLD"] } }, orderBy: { scheduledAt: "asc" }, select: { id: true, number: true, title: true, city: true, status: true, scheduledAt: true, pilotId: true, droneId: true, pilot: { select: { name: true } } } }),
    prisma.intervention.findMany({ where: { OR: [{ status: "TO_SCHEDULE" }, { status: "WEATHER_HOLD" }] }, orderBy: { createdAt: "asc" }, take: 8, select: { id: true, number: true, title: true, city: true, status: true, createdAt: true } }),
    prisma.quote.findMany({ where: { status: "SENT", sentAt: { lt: new Date(now.getTime() - 5 * 86_400_000) }, validUntil: { gte: now } }, orderBy: { sentAt: "asc" }, take: 8, select: { id: true, number: true, clientName: true, sentAt: true, viewedAt: true, totalTtcCents: true } }),
    prisma.lead.findMany({ where: { status: "NEW", createdAt: { gte: new Date(now.getTime() - 7 * 86_400_000) } }, orderBy: { createdAt: "desc" }, take: 8, select: { id: true, firstName: true, lastName: true, city: true, createdAt: true, tags: true } }),
    prisma.complianceDocument.findMany({ where: { status: "PENDING" }, orderBy: { createdAt: "asc" }, take: 8, select: { id: true, title: true, createdAt: true, user: { select: { name: true } }, lead: { select: { id: true, firstName: true, lastName: true } } } }),
    prisma.complianceDocument.count({ where: { status: "VALID", scope: { not: "CLIENT" }, expiresAt: { not: null, lte: new Date(now.getTime() + 30 * 86_400_000) } } }),
    prisma.task.findMany({ where: { ownerId: session!.user.id, status: { in: ["TODO", "IN_PROGRESS"] }, OR: [{ dueAt: null }, { dueAt: { lt: in2days } }] }, orderBy: [{ dueAt: "asc" }], take: 8, select: { id: true, title: true, dueAt: true, priority: true, leadId: true } }),
    prisma.activity.findMany({ where: { type: "NOTE", createdAt: { gte: new Date(now.getTime() - 30 * 86_400_000) }, metadata: { path: ["channel"], equals: CLIENT_CHANNEL } }, orderBy: { createdAt: "desc" }, take: 200, select: { leadId: true, metadata: true, description: true, createdAt: true, lead: { select: { firstName: true, lastName: true } } } }),
  ]).catch(() => [[], [], [], [], [], 0, [], []] as never);

  const checks = await Promise.all(soon.map(async (i) => ({ i, r: await readinessOf(i).catch(() => null) })));
  // Dernier message de chaque fil : s'il vient du client, il attend une réponse
  const seen = new Set<string>();
  const waiting = clientNotes.filter((n) => { if (!n.leadId || seen.has(n.leadId)) return false; seen.add(n.leadId); return (n.metadata as { from?: string } | null)?.from === "client"; });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-semibold tracking-tight">Secrétariat</h1>
        <p className="mt-1 text-sm text-muted-foreground">{now.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", timeZone: "Europe/Paris" })} · ce qui demande une action aujourd’hui.</p>
      </div>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        <Block title="Chantiers aujourd’hui et demain" icon={Plane} count={checks.length} href="/interventions" empty="Aucun chantier dans les 48 heures.">
          {checks.map(({ i, r }) => (
            <Link key={i.id} href={`/interventions/${i.id}`} className="block px-4 py-3 hover:bg-black/[0.02]">
              <p className="flex items-center gap-2 text-sm font-medium"><span className={`h-2 w-2 rounded-full ${r?.ready ? "bg-emerald-500" : "bg-rose-500"}`} />{day(i.scheduledAt!)} {time(i.scheduledAt!)} · {i.title}</p>
              <p className="text-xs text-muted-foreground">{[i.city, i.pilot?.name ?? "pilote à choisir", r && !r.ready ? `${r.issues.filter((x) => x.level === "block").length} blocage(s) documents` : null].filter(Boolean).join(" · ")}</p>
            </Link>
          ))}
        </Block>
        <Block title="Messages clients en attente" icon={MessageCircle} count={waiting.length} empty="Aucun client n’attend de réponse.">
          {waiting.map((n) => (
            <Link key={n.leadId} href={`/leads/${n.leadId}`} className="block px-4 py-3 hover:bg-black/[0.02]">
              <p className="text-sm font-medium">{n.lead?.firstName} {n.lead?.lastName}</p>
              <p className="truncate text-xs text-muted-foreground">{n.description}</p>
            </Link>
          ))}
        </Block>
        <Block title="Mes tâches" icon={CheckSquare} count={myTasks.length} href="/tasks" empty="Rien d’urgent.">
          {myTasks.map((t) => (
            <Link key={t.id} href={t.leadId ? `/leads/${t.leadId}` : "/tasks"} className="block px-4 py-3 hover:bg-black/[0.02]">
              <p className="text-sm">{t.priority === "URGENT" && <span className="mr-1 text-rose-600">●</span>}{t.title}</p>
              {t.dueAt && <p className={`text-xs ${t.dueAt < now ? "text-rose-700" : "text-muted-foreground"}`}>{day(t.dueAt)} {time(t.dueAt)}</p>}
            </Link>
          ))}
        </Block>
        <Block title="Chantiers à planifier" icon={CalendarClock} count={toPlan.length} href="/interventions" empty="Tout est planifié.">
          {toPlan.map((i) => (
            <Link key={i.id} href={`/interventions/${i.id}`} className="flex items-center justify-between gap-2 px-4 py-3 hover:bg-black/[0.02]">
              <span className="min-w-0"><span className="block truncate text-sm">N° {i.number} · {i.title}</span><span className="text-xs text-muted-foreground">{i.city ?? "—"}</span></span>
              <span className={`flex shrink-0 items-center gap-1 rounded px-1.5 py-0.5 text-[10px] ${INTERVENTION_STATUS_META[i.status].color}`}>{i.status === "WEATHER_HOLD" && <CloudRain className="h-3 w-3" />}{INTERVENTION_STATUS_META[i.status].label}</span>
            </Link>
          ))}
        </Block>
        <Block title="Devis à relancer" icon={Send} count={staleQuotes.length} href="/quotes" empty="Aucun devis en attente depuis plus de 5 jours.">
          {staleQuotes.map((q) => (
            <Link key={q.id} href={`/quotes/${q.id}`} className="block px-4 py-3 hover:bg-black/[0.02]">
              <p className="text-sm">{q.number} · {q.clientName}</p>
              <p className="text-xs text-muted-foreground">Envoyé le {day(q.sentAt!)} · {q.viewedAt ? "ouvert par le client" : "pas encore ouvert"}</p>
            </Link>
          ))}
        </Block>
        <Block title="Nouvelles demandes" icon={Inbox} count={newLeads.length} href="/leads" empty="Aucune demande non traitée cette semaine.">
          {newLeads.map((l) => (
            <Link key={l.id} href={`/leads/${l.id}`} className="block px-4 py-3 hover:bg-black/[0.02]">
              <p className="text-sm">{l.firstName} {l.lastName}</p>
              <p className="text-xs text-muted-foreground">{[l.city, day(l.createdAt), l.tags.includes("rappel-15min") ? "rappel 15 min promis" : null].filter(Boolean).join(" · ")}</p>
            </Link>
          ))}
        </Block>
        <Block title="Documents à vérifier" icon={FileSearch} count={pendingDocs.length} href="/conformite/documents?statut=a-verifier" empty="Rien à vérifier.">
          {pendingDocs.map((d) => (
            <Link key={d.id} href={d.lead ? `/leads/${d.lead.id}` : "/conformite/documents?statut=a-verifier"} className="block px-4 py-3 hover:bg-black/[0.02]">
              <p className="truncate text-sm">{d.title}</p>
              <p className="text-xs text-muted-foreground">{d.user?.name ?? (d.lead ? `${d.lead.firstName} ${d.lead.lastName}` : "")} · {day(d.createdAt)}</p>
            </Link>
          ))}
        </Block>
        <Link href="/conformite" className="flex items-center gap-4 rounded-2xl border border-black/5 bg-card p-5 hover:border-gold-500/30">
          <FileClock className="h-6 w-6 text-gold-500" />
          <span><span className="block text-sm font-semibold">{expiring} document{expiring > 1 ? "s" : ""} à renouveler sous 30 jours</span><span className="text-xs text-muted-foreground">Assurances, brevets, URSSAF, révisions de drones</span></span>
        </Link>
      </div>
    </div>
  );
}
