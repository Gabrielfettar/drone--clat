import { redirect } from "next/navigation";
import type { Role } from "@prisma/client";
import { CompanyCalendar } from "@/components/calendar/company-calendar";
import { auth } from "@/lib/auth";
import { can } from "@/lib/permissions";

export default async function CalendarPage() {
  const session = await auth();
  if (!session?.user) redirect("/login");
  if (!can(session.user.role as Role, "appointment.read.all")) redirect("/dashboard");

  return <CompanyCalendar />;
}
