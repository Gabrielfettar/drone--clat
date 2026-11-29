/**
 * Fallback demo data used if the DB is unavailable / not yet seeded.
 * Lets the dashboard render beautifully out-of-the-box.
 */
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
function subDays(date: Date, days: number) {
  const d = new Date(date);
  d.setDate(d.getDate() - days);
  return d;
}
function format(d: Date) {
  return `${MONTHS[d.getMonth()]} ${d.getDate()}`;
}

export function getDemoStats() {
  const series = Array.from({ length: 14 }).map((_, i) => {
    const d = subDays(new Date(), 13 - i);
    const seed = (i * 7 + 3) % 10;
    const leads = 12 + seed * 3 + (i % 4) * 2;
    return {
      name: format(d),
      leads,
      meetings: Math.round(leads * 0.32),
      deals: Math.round(leads * 0.12),
    };
  });

  return {
    kpis: {
      totalLeads: 4872,
      leadsDelta: 12.4,
      activeDeals: 184,
      wonValueThisMonth: 412000,
      wonDelta: 18.7,
      callsThisMonth: 1284,
      callsDelta: -3.2,
      appointments: 0,
      appointmentsDelta: 0,
      pipelineValue: 1840000,
      campaignsRunning: 7,
    },
    statusCounts: [
      { name: "NEW", value: 1820 },
      { name: "CONTACTED", value: 1240 },
      { name: "REPLIED", value: 720 },
      { name: "INTERESTED", value: 430 },
      { name: "BOOKED_CALL", value: 280 },
      { name: "NEGOTIATION", value: 142 },
      { name: "WON", value: 96 },
      { name: "LOST", value: 144 },
    ],
    specialtyCounts: [
      { name: "Cardiology", value: 542 },
      { name: "Dermatology", value: 480 },
      { name: "Dentistry", value: 412 },
      { name: "GP", value: 380 },
      { name: "Radiology", value: 312 },
      { name: "Ophthalmology", value: 268 },
      { name: "Pediatrics", value: 230 },
      { name: "Gynecology", value: 198 },
    ],
    recentActivities: [],
    topPipelineDeals: [],
    upcomingAppointments: [],
    series,
    campaignsSummary: [],
  };
}
