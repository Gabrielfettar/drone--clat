import Link from "next/link";
import {
  Users2,
  Briefcase,
  PhoneCall,
  CalendarCheck,
  Video,
  TrendingUp,
  ArrowRight,
  Sparkles,
} from "lucide-react";
import { auth } from "@/lib/auth";
import { getDashboardStats } from "@/lib/stats";
import { getDemoStats } from "@/lib/demo-stats";
import { KpiCard } from "@/components/dashboard/kpi-card";
import { PerformanceArea, StatusDonut, SpecialtyBars } from "@/components/dashboard/charts";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { LEAD_STATUS_META, DEAL_STAGE_META } from "@/lib/constants";
import { formatCurrency, initialsOf, fromNow } from "@/lib/utils";
import { Progress } from "@/components/ui/progress";

export default async function DashboardPage() {
  const session = await auth();
  const realStats = await getDashboardStats();
  // Les données de démonstration ne servent qu'en développement : en production, jamais de chiffres fictifs.
  const stats = realStats ?? (process.env.NODE_ENV !== "production" ? getDemoStats() : null);
  const isDemo = !realStats;
  if (!stats) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Tableau de bord indisponible</CardTitle>
          <CardDescription>Les indicateurs n’ont pas pu être calculés (base de données injoignable). Aucun chiffre n’est affiché plutôt que des données fictives. Rechargez la page dans un instant.</CardDescription>
        </CardHeader>
      </Card>
    );
  }

  const statusData = stats.statusCounts.map((s: { name: string; value: number }) => ({
    name: LEAD_STATUS_META[s.name as keyof typeof LEAD_STATUS_META]?.label ?? s.name,
    value: s.value,
  }));

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-4">
        <div>
          <p className="text-xs uppercase tracking-[0.2em] text-gold-500/80">Acquisition desk</p>
          <h1 className="font-display text-3xl font-semibold tracking-tight">
            Bon retour{session?.user?.name ? `, ${session.user.name.split(" ")[0]}` : ""}.
          </h1>
          <p className="text-sm text-muted-foreground">
            Voici l’état de l’activité Drone Éclat — données {isDemo ? "de démonstration" : "en temps réel"}.
          </p>
        </div>
        <div className="flex gap-2">
          <Button asChild variant="outline">
            <Link href="/analytics">
              <TrendingUp className="h-4 w-4" />
              Analytics
            </Link>
          </Button>
          <Button asChild>
            <Link href="/leads/new">
              <Sparkles className="h-4 w-4" />
              Nouveau lead
            </Link>
          </Button>
        </div>
      </div>

      {/* KPIs */}
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        <KpiCard
          label="Leads (30j)"
          value={stats.kpis.totalLeads}
          delta={stats.kpis.leadsDelta}
          hint="vs 30 jours précédents"
          icon={Users2}
          accent="gold"
          format="compact"
        />
        <KpiCard
          label="Deals actifs"
          value={stats.kpis.activeDeals}
          icon={Briefcase}
          hint={`Pipeline ${formatCurrency(stats.kpis.pipelineValue)}`}
          accent="sky"
        />
        <KpiCard
          label="Appels (30j)"
          value={stats.kpis.callsThisMonth}
          delta={stats.kpis.callsDelta}
          icon={PhoneCall}
          accent="violet"
          format="compact"
        />
        <KpiCard
          label="Rendez-vous (30j)"
          value={stats.kpis.appointments}
          delta={stats.kpis.appointmentsDelta}
          icon={CalendarCheck}
          accent="emerald"
        />
      </div>

      {/* Charts row */}
      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle>Performance acquisition</CardTitle>
              <CardDescription>Leads, meetings et deals — 14 derniers jours</CardDescription>
            </div>
            <Badge variant="gold">+{stats.kpis.leadsDelta.toFixed(1)}% ce mois</Badge>
          </CardHeader>
          <CardContent>
            <PerformanceArea data={stats.series} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Répartition statut</CardTitle>
            <CardDescription>Funnel d'acquisition global</CardDescription>
          </CardHeader>
          <CardContent>
            <StatusDonut data={statusData} />
            <div className="mt-2 grid grid-cols-2 gap-2">
              {statusData.slice(0, 6).map((s, i) => (
                <div key={s.name} className="flex items-center gap-2 text-xs">
                  <span
                    className="h-2 w-2 rounded-full"
                    style={{
                      background: ["#e2b13a", "#2d52b8", "#34d399", "#a78bfa", "#38bdf8", "#fb7185"][i],
                    }}
                  />
                  <span className="text-muted-foreground truncate">{s.name}</span>
                  <span className="ml-auto font-medium">{s.value.toLocaleString()}</span>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Specialties + Top pipeline */}
      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle>Top secteurs d’activité</CardTitle>
              <CardDescription>Volumes de prospects par secteur</CardDescription>
            </div>
            <Button asChild variant="ghost" size="sm">
              <Link href="/leads">
                Voir tout <ArrowRight className="h-4 w-4" />
              </Link>
            </Button>
          </CardHeader>
          <CardContent>
            <SpecialtyBars data={stats.specialtyCounts} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle>Top deals</CardTitle>
              <CardDescription>Plus grosses opportunités actives</CardDescription>
            </div>
            <Button asChild variant="ghost" size="sm">
              <Link href="/pipeline"><ArrowRight className="h-4 w-4" /></Link>
            </Button>
          </CardHeader>
          <CardContent className="space-y-3">
            {stats.topPipelineDeals.length === 0 ? (
              <p className="text-sm text-muted-foreground">Aucune opportunité pour le moment.</p>
            ) : (
              stats.topPipelineDeals.map((deal: any) => (
                <DealRow key={deal.id} deal={deal} />
              ))
            )}
          </CardContent>
        </Card>
      </div>

      {/* Activities + Tasks */}
      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Activité récente</CardTitle>
            <CardDescription>Pulse temps réel de l'équipe</CardDescription>
          </CardHeader>
          <CardContent>
            {stats.recentActivities.length === 0 ? (
              <p className="text-sm text-muted-foreground">Aucune activité récente.</p>
            ) : (
              <ul className="space-y-3">
                {stats.recentActivities.map((a: any) => (
                  <ActivityRow key={a.id} activity={a} />
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Rendez-vous à venir</CardTitle>
            <CardDescription>Prochains rendez-vous planifiés</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {stats.upcomingAppointments.length === 0 ? (
              <p className="text-sm text-muted-foreground">Aucun rendez-vous à venir.</p>
            ) : (
              stats.upcomingAppointments.map((appointment: any) => (
                <AppointmentRow key={appointment.id} appointment={appointment} />
              ))
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

/* --- helpers --- */

function DealRow({ deal }: { deal: any }) {
  const stage = DEAL_STAGE_META[deal.stage as keyof typeof DEAL_STAGE_META];
  return (
    <div className="flex items-center gap-3 rounded-lg border border-black/5 bg-black/[0.02] p-3 hover:bg-black/[0.04] transition-colors">
      <Avatar className="h-8 w-8">
        {deal.owner?.image && <AvatarImage src={deal.owner.image} alt={deal.owner?.name ?? ""} />}
        <AvatarFallback className="bg-gold-500/10 text-gold-600 text-xs">
          {initialsOf(deal.owner?.name ?? "?")}
        </AvatarFallback>
      </Avatar>
      <div className="flex-1 min-w-0">
        <p className="text-sm font-medium truncate">{deal.title}</p>
        <p className="text-xs text-muted-foreground truncate">
          {deal.company?.name ?? `${deal.lead?.firstName ?? ""} ${deal.lead?.lastName ?? ""}`.trim()}
        </p>
      </div>
      <div className="text-right">
        <p className="text-sm font-semibold text-gold-600">{formatCurrency(deal.value)}</p>
        <Badge variant="outline" className={`text-[10px] ${stage?.accent ?? ""}`}>{stage?.label ?? deal.stage}</Badge>
      </div>
    </div>
  );
}

function ActivityRow({ activity }: { activity: any }) {
  return (
    <li className="flex gap-3">
      <Avatar className="h-7 w-7 mt-0.5">
        {activity.user?.image && <AvatarImage src={activity.user.image} alt={activity.user?.name ?? ""} />}
        <AvatarFallback className="text-[10px] bg-secondary">{initialsOf(activity.user?.name ?? "?")}</AvatarFallback>
      </Avatar>
      <div className="flex-1 text-sm">
        <p className="leading-tight">
          <span className="font-medium">{activity.user?.name ?? "System"}</span>{" "}
          <span className="text-muted-foreground">{activity.title}</span>
          {activity.lead && (
            <Link
              href={`/leads/${activity.lead.id}`}
              className="ml-1 text-gold-600 hover:underline"
            >
              {activity.lead.firstName} {activity.lead.lastName}
            </Link>
          )}
        </p>
        <p className="text-xs text-muted-foreground">{fromNow(activity.createdAt)}</p>
      </div>
    </li>
  );
}

function AppointmentRow({ appointment }: { appointment: any }) {
  return (
    <div className="flex items-center gap-3 rounded-lg border border-black/5 bg-black/[0.02] p-3 hover:bg-black/[0.04] transition-colors">
      <CalendarCheck className="h-4 w-4 text-emerald-600" />
      <Link href={appointment.lead ? `/leads/${appointment.lead.id}` : "/tasks"} className="flex-1 min-w-0">
        <p className="text-sm font-medium truncate">{appointment.title}</p>
        <p className="text-xs text-muted-foreground">
          {new Intl.DateTimeFormat("fr-FR", {
            weekday: "short",
            day: "numeric",
            month: "short",
            hour: "2-digit",
            minute: "2-digit",
          }).format(new Date(appointment.startsAt))}
        </p>
      </Link>
      {appointment.googleMeetLink && (
        <a
          href={appointment.googleMeetLink}
          target="_blank"
          rel="noreferrer"
          className="text-emerald-600 hover:text-emerald-700"
          aria-label="Rejoindre le Google Meet"
        >
          <Video className="h-4 w-4" />
        </a>
      )}
      <Avatar className="h-6 w-6">
        {appointment.user?.image && <AvatarImage src={appointment.user.image} />}
        <AvatarFallback className="text-[9px] bg-secondary">{initialsOf(appointment.user?.name ?? "?")}</AvatarFallback>
      </Avatar>
    </div>
  );
}

/* Demo placeholders when DB is empty */
function DemoDealsList() {
  const items = [
    { name: "Centre Cardio Paris-Est",  amount: 84000,  stage: "NEGOTIATION", owner: "Léa M." },
    { name: "Clinique Dermavie Lyon",   amount: 62000,  stage: "PROPOSAL",    owner: "Antoine B." },
    { name: "Cabinet Dr. Lefèvre",      amount: 38000,  stage: "QUALIFIED",   owner: "Sofia K." },
    { name: "Groupe Ophta Provence",    amount: 154000, stage: "NEGOTIATION", owner: "Marc T." },
    { name: "Polyclinique du Rhône",    amount: 92000,  stage: "PROPOSAL",    owner: "Elise V." },
  ];
  return (
    <>
      {items.map((d) => (
        <div key={d.name} className="flex items-center gap-3 rounded-lg border border-black/5 bg-black/[0.02] p-3">
          <Avatar className="h-8 w-8">
            <AvatarFallback className="bg-gold-500/10 text-gold-600 text-xs">{initialsOf(d.owner)}</AvatarFallback>
          </Avatar>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-medium truncate">{d.name}</p>
            <p className="text-xs text-muted-foreground">{d.owner}</p>
          </div>
          <div className="text-right">
            <p className="text-sm font-semibold text-gold-600">{formatCurrency(d.amount)}</p>
            <Badge variant="outline" className="text-[10px]">{DEAL_STAGE_META[d.stage as keyof typeof DEAL_STAGE_META]?.label}</Badge>
          </div>
        </div>
      ))}
    </>
  );
}

function DemoActivityList() {
  const items = [
    { who: "Léa Martin",   what: "a logué un appel avec",         lead: "Dr. Bernard Cohen",     when: "il y a 12 min" },
    { who: "Antoine Berger", what: "a déplacé un deal en",        lead: "Negotiation",            when: "il y a 38 min" },
    { who: "Sofia Khelifi", what: "a ajouté une note sur",        lead: "Clinique Vauban",        when: "il y a 1 h" },
    { who: "Marc Tournier", what: "a envoyé une campagne à",      lead: "248 prospects",          when: "il y a 2 h" },
    { who: "Léa Martin",   what: "a réservé un meeting avec",     lead: "Dr. Aïcha Benali",       when: "il y a 3 h" },
  ];
  return (
    <ul className="space-y-3">
      {items.map((a, i) => (
        <li key={i} className="flex gap-3">
          <Avatar className="h-7 w-7 mt-0.5">
            <AvatarFallback className="text-[10px] bg-secondary">{initialsOf(a.who)}</AvatarFallback>
          </Avatar>
          <div className="flex-1 text-sm">
            <p className="leading-tight">
              <span className="font-medium">{a.who}</span>{" "}
              <span className="text-muted-foreground">{a.what}</span>{" "}
              <span className="text-gold-600">{a.lead}</span>
            </p>
            <p className="text-xs text-muted-foreground">{a.when}</p>
          </div>
        </li>
      ))}
    </ul>
  );
}

function DemoTaskList() {
  const items = [
    { title: "Relancer Dr. Cohen", due: "Aujourd'hui 14:00", owner: "Léa M." },
    { title: "Préparer proposition Centre Cardio", due: "Demain 09:00", owner: "Antoine B." },
    { title: "Démo Cabinet Lefèvre", due: "Vendredi 11:00", owner: "Sofia K." },
    { title: "Suivi Clinique Vauban", due: "Lun. 15:30", owner: "Marc T." },
  ];
  return (
    <>
      {items.map((t) => (
        <div key={t.title} className="flex items-center gap-3 rounded-lg border border-black/5 bg-black/[0.02] p-3">
          <span className="h-2 w-2 rounded-full bg-gold-400" />
          <div className="flex-1 min-w-0">
            <p className="text-sm font-medium truncate">{t.title}</p>
            <p className="text-xs text-muted-foreground">{t.due}</p>
          </div>
          <Avatar className="h-6 w-6">
            <AvatarFallback className="text-[9px] bg-secondary">{initialsOf(t.owner)}</AvatarFallback>
          </Avatar>
        </div>
      ))}
    </>
  );
}
