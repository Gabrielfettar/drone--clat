import { prisma } from "@/lib/db";

const MONTHS = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
function subDays(date: Date, days: number) {
  const d = new Date(date);
  d.setDate(d.getDate() - days);
  return d;
}
function startOfDay(date: Date) {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  return d;
}
function format(date: Date, pattern: "yyyy-MM-dd" | "MMM d") {
  if (pattern === "yyyy-MM-dd") {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, "0");
    const d = String(date.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }
  return `${MONTHS[date.getMonth()]} ${date.getDate()}`;
}

export async function getDashboardStats() {
  try {
    const since30 = subDays(new Date(), 30);
    const since60 = subDays(new Date(), 60);

    const [
      totalLeads,
      leadsPrev,
      activeDeals,
      wonDeals,
      wonDealsPrev,
      callsThisMonth,
      callsPrev,
      appointments,
      appointmentsPrev,
      pipelineValue,
      campaignsRunning,
      statusCounts,
      specialtyCounts,
      recentActivities,
      topPipelineDeals,
      upcomingAppointments,
      activityByDay,
      campaignsSummary,
    ] = await Promise.all([
      prisma.lead.count({ where: { createdAt: { gte: since30 } } }),
      prisma.lead.count({ where: { createdAt: { gte: since60, lt: since30 } } }),
      prisma.deal.count({ where: { stage: { notIn: ["WON", "LOST"] } } }),
      prisma.deal.findMany({
        where: { stage: "WON", updatedAt: { gte: since30 } },
        select: { value: true },
      }),
      prisma.deal.findMany({
        where: { stage: "WON", updatedAt: { gte: since60, lt: since30 } },
        select: { value: true },
      }),
      prisma.call.count({ where: { createdAt: { gte: since30 } } }),
      prisma.call.count({ where: { createdAt: { gte: since60, lt: since30 } } }),
      prisma.appointment.count({
        where: { createdAt: { gte: since30 }, status: { not: "CANCELED" } },
      }),
      prisma.appointment.count({
        where: { createdAt: { gte: since60, lt: since30 }, status: { not: "CANCELED" } },
      }),
      prisma.deal.aggregate({
        _sum: { value: true },
        where: { stage: { notIn: ["WON", "LOST"] } },
      }),
      prisma.campaign.count({ where: { status: "RUNNING" } }),
      prisma.lead.groupBy({
        by: ["status"],
        _count: { _all: true },
      }),
      prisma.lead.groupBy({
        by: ["specialty"],
        _count: { _all: true },
        orderBy: { _count: { specialty: "desc" } },
        take: 8,
      }),
      prisma.activity.findMany({
        orderBy: { createdAt: "desc" },
        take: 10,
        include: {
          user: { select: { name: true, image: true } },
          lead: { select: { id: true, firstName: true, lastName: true } },
        },
      }),
      prisma.deal.findMany({
        where: { stage: { notIn: ["WON", "LOST"] } },
        orderBy: { value: "desc" },
        take: 5,
        include: {
          lead: { select: { firstName: true, lastName: true } },
          company: { select: { name: true } },
          owner: { select: { name: true, image: true } },
        },
      }),
      prisma.appointment.findMany({
        where: { status: "SCHEDULED", startsAt: { gte: new Date() } },
        orderBy: { startsAt: "asc" },
        take: 6,
        include: {
          user: { select: { name: true, image: true } },
          lead: { select: { id: true, firstName: true, lastName: true } },
        },
      }),
      prisma.$queryRawUnsafe<{ day: Date; count: bigint }[]>(
        `SELECT date_trunc('day', "createdAt") AS day, COUNT(*) AS count
         FROM "Lead" WHERE "createdAt" >= $1 GROUP BY 1 ORDER BY 1 ASC`,
        since30
      ),
      prisma.campaign.findMany({
        where: { status: { in: ["RUNNING", "COMPLETED"] } },
        orderBy: { updatedAt: "desc" },
        take: 6,
        select: {
          id: true,
          name: true,
          sentCount: true,
          openCount: true,
          replyCount: true,
          positiveReplyCount: true,
          meetingsBooked: true,
          status: true,
        },
      }),
    ]);

    const wonValueThisMonth = wonDeals.reduce((s, d) => s + d.value, 0);
    const wonValuePrev = wonDealsPrev.reduce((s, d) => s + d.value, 0);

    // Rendez-vous planifiés et affaires signées, jour par jour, sur les 14 derniers jours.
    const since14 = startOfDay(subDays(new Date(), 13));
    const [recentMeetings, recentWon] = await Promise.all([
      prisma.appointment.findMany({ where: { startsAt: { gte: since14, lte: new Date() } }, select: { startsAt: true } }),
      prisma.deal.findMany({ where: { stage: "WON", updatedAt: { gte: since14 } }, select: { updatedAt: true } }),
    ]);
    const countByDay = (dates: Date[]) => dates.reduce((m, d) => { const k = format(startOfDay(d), "yyyy-MM-dd"); return m.set(k, (m.get(k) ?? 0) + 1); }, new Map<string, number>());
    const meetingsByDay = countByDay(recentMeetings.map((a) => a.startsAt));
    const wonByDay = countByDay(recentWon.map((d) => d.updatedAt));

    const series = Array.from({ length: 14 }).map((_, i) => {
      const d = subDays(new Date(), 13 - i);
      const key = format(startOfDay(d), "yyyy-MM-dd");
      const row = activityByDay.find(
        (r) => format(startOfDay(new Date(r.day)), "yyyy-MM-dd") === key
      );
      // Uniquement des données réelles : un jour sans activité vaut 0.
      return {
        name: format(d, "MMM d"),
        leads: row ? Number(row.count) : 0,
        meetings: meetingsByDay.get(key) ?? 0,
        deals: wonByDay.get(key) ?? 0,
      };
    });

    return {
      kpis: {
        totalLeads,
        leadsDelta: pctDelta(totalLeads, leadsPrev),
        activeDeals,
        wonValueThisMonth,
        wonDelta: pctDelta(wonValueThisMonth, wonValuePrev),
        callsThisMonth,
        callsDelta: pctDelta(callsThisMonth, callsPrev),
        appointments,
        appointmentsDelta: pctDelta(appointments, appointmentsPrev),
        pipelineValue: pipelineValue._sum.value ?? 0,
        campaignsRunning,
      },
      statusCounts: statusCounts.map((s) => ({ name: s.status, value: s._count._all })),
      specialtyCounts: specialtyCounts
        .filter((s) => s.specialty)
        .map((s) => ({ name: s.specialty ?? "Unknown", value: s._count._all })),
      recentActivities,
      topPipelineDeals,
      upcomingAppointments,
      series,
      campaignsSummary,
    };
  } catch {
    return null;
  }
}

function pctDelta(now: number, prev: number) {
  if (!prev) return now ? 100 : 0;
  return ((now - prev) / prev) * 100;
}
