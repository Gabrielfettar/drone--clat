import Link from "next/link";
import { CheckSquare, Clock, AlertTriangle, CheckCircle2, CalendarCheck, Video } from "lucide-react";
import { prisma } from "@/lib/db";
import { auth } from "@/lib/auth";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { TaskRow } from "@/components/tasks/task-row";
import { TASK_PRIORITY_META, TASK_STATUS_META } from "@/lib/constants";
import { fromNow, initialsOf, isOverdue } from "@/lib/utils";
import { KpiCard } from "@/components/dashboard/kpi-card";

export default async function TasksPage() {
  const session = await auth();

  let tasks: any[] = [];
  let appointments: any[] = [];
  try {
    [tasks, appointments] = await Promise.all([
      prisma.task.findMany({
        orderBy: [{ status: "asc" }, { dueAt: "asc" }],
        take: 200,
        include: {
          lead: { select: { id: true, firstName: true, lastName: true } },
          owner: { select: { name: true, image: true } },
        },
      }),
      prisma.appointment.findMany({
        where: { status: "SCHEDULED", startsAt: { gte: new Date() } },
        orderBy: { startsAt: "asc" },
        take: 50,
        include: {
          lead: { select: { id: true, firstName: true, lastName: true } },
          user: { select: { name: true, image: true } },
        },
      }),
    ]);
  } catch {
    tasks = [];
    appointments = [];
  }

  const open = tasks.filter((t) => t.status !== "DONE" && t.status !== "CANCELED");
  const done = tasks.filter((t) => t.status === "DONE");
  const overdue = open.filter((t) => t.dueAt && isOverdue(t.dueAt));
  const today = open.filter((t) => {
    if (!t.dueAt) return false;
    const d = new Date(t.dueAt);
    const now = new Date();
    return d.toDateString() === now.toDateString();
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-semibold tracking-tight">Tâches</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Suivi des actions à mener — relances, follow-ups, RDV
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <KpiCard icon={CheckSquare} label="Ouvertes" value={open.length} hint={`${tasks.length} au total`} />
        <KpiCard icon={Clock} label="Aujourd'hui" value={today.length} accent="sky" />
        <KpiCard icon={AlertTriangle} label="En retard" value={overdue.length} accent="rose" />
        <KpiCard icon={CheckCircle2} label="Terminées" value={done.length} accent="emerald" />
        <KpiCard icon={CalendarCheck} label="Rendez-vous" value={appointments.length} accent="gold" />
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm">Rendez-vous à venir</CardTitle>
        </CardHeader>
        <CardContent>
          {appointments.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">Aucun rendez-vous à venir.</p>
          ) : (
            <div className="space-y-2">
              {appointments.map((appointment) => (
                <div key={appointment.id} className="flex items-center gap-3 rounded-lg border border-black/5 bg-black/[0.02] p-3">
                  <CalendarCheck className="h-4 w-4 text-emerald-600" />
                  <Link href={appointment.lead ? `/leads/${appointment.lead.id}` : "/tasks"} className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{appointment.title}</p>
                    <p className="text-xs text-muted-foreground">
                      {new Intl.DateTimeFormat("fr-FR", {
                        weekday: "long",
                        day: "numeric",
                        month: "long",
                        hour: "2-digit",
                        minute: "2-digit",
                      }).format(new Date(appointment.startsAt))}
                      {appointment.lead && ` · ${appointment.lead.firstName} ${appointment.lead.lastName}`}
                    </p>
                  </Link>
                  {appointment.googleMeetLink && (
                    <a
                      href={appointment.googleMeetLink}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-md bg-emerald-500/15 px-2.5 py-1.5 text-xs font-medium text-emerald-700 hover:bg-emerald-500/25"
                    >
                      <Video className="h-3.5 w-3.5" />
                      Rejoindre
                    </a>
                  )}
                  <Avatar className="h-7 w-7">
                    {appointment.user?.image && <AvatarImage src={appointment.user.image} />}
                    <AvatarFallback className="bg-secondary text-[9px]">{initialsOf(appointment.user?.name)}</AvatarFallback>
                  </Avatar>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm">À faire</CardTitle>
        </CardHeader>
        <CardContent>
          {open.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">Tu es à jour ✨</p>
          ) : (
            <div className="space-y-2">
              {open.map((t) => <TaskRow key={t.id} task={t} />)}
            </div>
          )}
        </CardContent>
      </Card>

      {done.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-sm">Récemment terminées</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-2 opacity-70">
              {done.slice(0, 10).map((t) => <TaskRow key={t.id} task={t} />)}
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
