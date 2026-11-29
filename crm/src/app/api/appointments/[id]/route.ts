import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { auth } from "@/lib/auth";
import { can } from "@/lib/permissions";
import type { Role, AppointmentStatus } from "@prisma/client";
import { getCalendarClientForUser, cancelMeetEvent } from "@/lib/google";

type Params = { params: Promise<{ id: string }> };

export async function PATCH(req: Request, { params }: Params) {
  const session = await auth();
  if (!session?.user)
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const role = session.user.role as Role;
  if (!can(role, "appointment.write"))
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const { id } = await params;
  const body = await req.json();

  const appointment = await prisma.appointment.findUnique({ where: { id } });
  if (!appointment)
    return NextResponse.json({ error: "Not found" }, { status: 404 });

  const status = body.status as AppointmentStatus | undefined;

  // Cancel the Google event when the appointment is canceled
  if (
    status === "CANCELED" &&
    appointment.googleEventId &&
    appointment.userId
  ) {
    const calendar = await getCalendarClientForUser(appointment.userId);
    if (calendar) {
      await cancelMeetEvent(calendar, appointment.googleEventId).catch((e) =>
        console.error("Failed to cancel Google event", e)
      );
    }
  }

  const updated = await prisma.appointment.update({
    where: { id },
    data: {
      ...(status ? { status } : {}),
      ...(body.title !== undefined ? { title: body.title } : {}),
      ...(body.description !== undefined ? { description: body.description } : {}),
      ...(body.startsAt ? { startsAt: new Date(body.startsAt) } : {}),
      ...(body.durationMin ? { durationMin: body.durationMin } : {}),
    },
  });

  return NextResponse.json(updated);
}
