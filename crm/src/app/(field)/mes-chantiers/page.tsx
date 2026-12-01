import Link from "next/link";
import { BookOpenCheck, CalendarClock, ChevronRight, MapPin } from "lucide-react";
import { prisma } from "@/lib/db";
import { auth } from "@/lib/auth";
import { assignedTo } from "@/lib/team";
import { INTERVENTION_STATUS_META } from "@/lib/constants";

export const dynamic = "force-dynamic";

const fmtDay = (d: Date) => d.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", timeZone: "Europe/Paris" });
const fmtTime = (d: Date) => d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Paris" });
const endTime = (d: Date, min: number) => fmtTime(new Date(d.getTime() + min * 60_000));

/** Les chantiers confiés à la personne connectée (responsable ou équipier). */
export default async function MyInterventionsPage() {
  const session = await auth();
  const me = session!.user.id;
  const since = new Date(Date.now() - 30 * 86_400_000);
  const items = await prisma.intervention.findMany({
    where: { status: { not: "CANCELED" }, AND: [assignedTo(me), { OR: [{ scheduledAt: null }, { scheduledAt: { gte: since } }] }] },
    orderBy: [{ scheduledAt: "asc" }],
    take: 200,
    select: { id: true, title: true, status: true, scheduledAt: true, durationMin: true, address: true, postalCode: true, city: true, services: true, surfaceM2: true, pilotId: true },
  }).catch(() => []);

  const startOfToday = new Date(); startOfToday.setHours(0, 0, 0, 0);
  const current = items.filter((i) => i.status === "IN_PROGRESS");
  const upcoming = items.filter((i) => i.status !== "IN_PROGRESS" && i.scheduledAt && i.scheduledAt >= startOfToday && ["SCHEDULED", "WEATHER_HOLD"].includes(i.status));
  const toSchedule = items.filter((i) => i.status === "TO_SCHEDULE" || (!i.scheduledAt && i.status === "SCHEDULED"));
  const past = items.filter((i) => ["DONE", "INVOICED", "PAID"].includes(i.status)).reverse().slice(0, 15);
  const byDay = new Map<string, typeof upcoming>();
  for (const i of upcoming) byDay.set(fmtDay(i.scheduledAt!), [...(byDay.get(fmtDay(i.scheduledAt!)) ?? []), i]);

  const Row = ({ i }: { i: (typeof items)[number] }) => {
    const meta = INTERVENTION_STATUS_META[i.status];
    return (
      <Link href={`/mes-chantiers/${i.id}`} className="flex items-center gap-3 rounded-xl border border-black/5 bg-card p-4 shadow-sm active:bg-black/[0.03]">
        <div className="min-w-0 flex-1 space-y-1">
          <p className="text-sm font-semibold">{i.scheduledAt ? `${fmtTime(i.scheduledAt)} – ${endTime(i.scheduledAt, i.durationMin)}` : "Date à fixer"}</p>
          <p className="truncate text-sm">{i.title}</p>
          <p className="flex items-center gap-1 truncate text-xs text-muted-foreground"><MapPin className="h-3 w-3 shrink-0" /> {[i.address, i.postalCode, i.city].filter(Boolean).join(" ") || "Adresse à venir"}</p>
          <div className="flex flex-wrap items-center gap-1.5">
            <span className={`rounded px-1.5 py-0.5 text-[10px] ${meta.color}`}>{meta.label}</span>
            {i.surfaceM2 ? <span className="text-[10px] text-muted-foreground">{i.surfaceM2} m²</span> : null}
            {i.pilotId !== me && <span className="text-[10px] text-muted-foreground">· équipier</span>}
          </div>
        </div>
        <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
      </Link>
    );
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-xl font-semibold">Bonjour {session!.user.name?.split(" ")[0] ?? ""}</h1>
        <p className="text-sm text-muted-foreground">{upcoming.length ? `${upcoming.length} chantier${upcoming.length > 1 ? "s" : ""} à venir.` : "Aucun chantier à venir pour l’instant."}</p>
      </div>
      <Link href="/process-intervention" className="flex items-center gap-3 rounded-xl bg-navy-900 p-4 text-white">
        <BookOpenCheck className="h-6 w-6 shrink-0 text-gold-300" />
        <span className="min-w-0 flex-1"><span className="block text-sm font-semibold">Le process d’intervention</span><span className="block text-xs text-navy-200">Veille, Kangoo, tenue, client, dilution Dalep : 5 minutes de lecture</span></span>
        <ChevronRight className="h-4 w-4 shrink-0 text-navy-200" />
      </Link>
      {current.length > 0 && <section className="space-y-2"><h2 className="text-xs font-semibold uppercase tracking-wider text-cyan-700">En cours</h2>{current.map((i) => <Row key={i.id} i={i} />)}</section>}
      {[...byDay.entries()].map(([day, list]) => (
        <section key={day} className="space-y-2">
          <h2 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground"><CalendarClock className="h-3.5 w-3.5" /> {day}</h2>
          {list.map((i) => <Row key={i.id} i={i} />)}
        </section>
      ))}
      {toSchedule.length > 0 && <section className="space-y-2"><h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Date à fixer</h2>{toSchedule.map((i) => <Row key={i.id} i={i} />)}</section>}
      {past.length > 0 && <section className="space-y-2"><h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Réalisés (30 derniers jours)</h2>{past.map((i) => <Row key={i.id} i={i} />)}</section>}
    </div>
  );
}
