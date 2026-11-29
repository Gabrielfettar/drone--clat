import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { auth } from "@/lib/auth";
import { can } from "@/lib/permissions";
import type { Role } from "@prisma/client";
import { getCalendarClientForUser, createMeetEvent } from "@/lib/google";
import { advanceDealForLead } from "@/lib/deal-sync";

export async function GET(req: Request) {
  const session = await auth();
  if (!session?.user)
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const role = session.user.role as Role;
  if (!can(role, "appointment.read"))
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const { searchParams } = new URL(req.url);
  const leadId = searchParams.get("leadId");
  const from = searchParams.get("from");
  const to = searchParams.get("to");

  const appointments = await prisma.appointment.findMany({
    where: {
      ...(leadId ? { leadId } : {}),
      ...(from || to
        ? {
            startsAt: {
              ...(from ? { gte: new Date(from) } : {}),
              ...(to ? { lte: new Date(to) } : {}),
            },
          }
        : {}),
    },
    include: {
      lead: { select: { id: true, firstName: true, lastName: true, email: true, phone: true } },
      user: { select: { id: true, name: true } },
    },
    orderBy: { startsAt: "asc" },
  });

  return NextResponse.json(appointments);
}

export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user)
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const role = session.user.role as Role;
  if (!can(role, "appointment.write"))
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const { leadId, title, description, startsAt, durationMin, userId, attendeeEmail, attendeeName } =
    await req.json();

  if (!startsAt || !leadId)
    return NextResponse.json({ error: "leadId and startsAt required" }, { status: 400 });

  const organizerId = userId ?? session.user.id;
  const lead = await prisma.lead.findUnique({ where: { id: leadId } });
  if (!lead)
    return NextResponse.json({ error: "Lead not found" }, { status: 404 });

  const email = attendeeEmail ?? lead.email;
  const name =
    attendeeName ?? `${lead.firstName} ${lead.lastName}`.trim();
  const appointmentTitle =
    title ?? `Visite Drone Éclat — ${name}`;

  // Create the appointment row first
  const appointment = await prisma.appointment.create({
    data: {
      title: appointmentTitle,
      description: description ?? null,
      startsAt: new Date(startsAt),
      durationMin: durationMin ?? 30,
      leadId,
      userId: organizerId,
      attendeeEmail: email,
      attendeeName: name,
    },
  });

  // Then try to create the Google Calendar event with Meet
  const calendar = await getCalendarClientForUser(organizerId);
  if (calendar) {
    try {
      const event = await createMeetEvent(calendar, {
        title: appointmentTitle,
        description: description ?? undefined,
        startsAt: appointment.startsAt,
        durationMin: appointment.durationMin,
        attendeeEmail: email ?? undefined,
        attendeeName: name,
      });
      await prisma.appointment.update({
        where: { id: appointment.id },
        data: {
          googleEventId: event.eventId,
          googleMeetLink: event.meetLink,
          googleCalendarId: "primary",
        },
      });
    } catch (e) {
      console.error("Google Calendar event creation failed", e);
      return NextResponse.json(
        {
          ...appointment,
          warning:
            "Rendez-vous créé mais l'événement Google Calendar a échoué (compte Google connecté ?)",
        },
        { status: 201 }
      );
    }
  } else {
    return NextResponse.json(
      {
        ...appointment,
        warning: "Rendez-vous créé sans lien Meet : connectez votre compte Google dans les paramètres.",
      },
      { status: 201 }
    );
  }

  // Log activity on the lead
  await prisma.activity
    .create({
      data: {
        leadId,
        userId: session.user.id,
        type: "MEETING",
        title: `Rendez-vous planifié : ${appointmentTitle}`,
        description: description ?? null,
      },
    })
    .catch(() => {});

  await advanceDealForLead(leadId, "DISCOVERY", session.user.id);

  const created = await prisma.appointment.findUnique({
    where: { id: appointment.id },
    include: { lead: true, user: { select: { id: true, name: true } } },
  });
  return NextResponse.json(created, { status: 201 });
}
