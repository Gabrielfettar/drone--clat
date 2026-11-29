import { NextResponse } from "next/server";
import type { Role } from "@prisma/client";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { getCalendarClientForUser } from "@/lib/google";
import { can } from "@/lib/permissions";

const MAX_RANGE_MS = 62 * 24 * 60 * 60 * 1000;

type CalendarOwner = {
  id: string;
  name: string | null;
  email: string;
  image: string | null;
  googleEmail: string | null;
};

type CompanyEvent = {
  id: string;
  iCalUID: string;
  title: string;
  description: string | null;
  startsAt: string;
  endsAt: string;
  allDay: boolean;
  status: string;
  htmlLink: string | null;
  meetLink: string | null;
  owners: CalendarOwner[];
};

export async function GET(req: Request) {
  const session = await auth();
  if (!session?.user)
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!can(session.user.role as Role, "appointment.read.all"))
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const { searchParams } = new URL(req.url);
  const from = new Date(searchParams.get("from") ?? "");
  const to = new Date(searchParams.get("to") ?? "");
  if (
    Number.isNaN(from.getTime()) ||
    Number.isNaN(to.getTime()) ||
    from >= to ||
    to.getTime() - from.getTime() > MAX_RANGE_MS
  ) {
    return NextResponse.json(
      { error: "Période invalide ou supérieure à 62 jours" },
      { status: 400 }
    );
  }

  const users = await prisma.user.findMany({
    where: { isActive: true, googleRefreshToken: { not: null } },
    select: {
      id: true,
      name: true,
      email: true,
      image: true,
      googleEmail: true,
    },
    orderBy: { name: "asc" },
  });

  const results = await Promise.all(
    users.map(async (user) => {
      try {
        const calendar = await getCalendarClientForUser(user.id);
        if (!calendar) return { user, events: [], error: true };
        const response = await calendar.events.list({
          calendarId: "primary",
          timeMin: from.toISOString(),
          timeMax: to.toISOString(),
          singleEvents: true,
          orderBy: "startTime",
          maxResults: 500,
        });
        return { user, events: response.data.items ?? [], error: false };
      } catch (error) {
        console.error(`Google Calendar read failed for user ${user.id}`, error);
        return { user, events: [], error: true };
      }
    })
  );

  const merged = new Map<string, CompanyEvent>();
  for (const result of results) {
    for (const event of result.events) {
      const start = event.start?.dateTime ?? event.start?.date;
      if (!event.id || !start) continue;
      const allDay = !event.start?.dateTime;
      const end = event.end?.dateTime ?? event.end?.date ?? start;
      const key = event.iCalUID ?? `${result.user.id}:${event.id}`;
      const existing = merged.get(key);
      if (existing) {
        if (!existing.owners.some((owner) => owner.id === result.user.id))
          existing.owners.push(result.user);
        continue;
      }
      merged.set(key, {
        id: event.id,
        iCalUID: key,
        title: event.summary ?? "Sans titre",
        description: event.description ?? null,
        startsAt: new Date(start).toISOString(),
        endsAt: new Date(end).toISOString(),
        allDay,
        status: event.status ?? "confirmed",
        htmlLink: event.htmlLink ?? null,
        meetLink: event.hangoutLink ?? null,
        owners: [result.user],
      });
    }
  }

  return NextResponse.json({
    events: [...merged.values()].sort(
      (a, b) => new Date(a.startsAt).getTime() - new Date(b.startsAt).getTime()
    ),
    accounts: users.map(({ id, name, email, image, googleEmail }) => ({
      id,
      name,
      email,
      image,
      googleEmail,
      available: !results.find((result) => result.user.id === id)?.error,
    })),
  });
}
