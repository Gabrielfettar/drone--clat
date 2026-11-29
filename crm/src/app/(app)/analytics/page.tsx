import { redirect } from "next/navigation";
import { Activity, Users, TrendingUp, Target, BarChart3, Megaphone, Phone, CalendarCheck2 } from "lucide-react";
import { auth } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { prisma } from "@/lib/db";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { KpiCard } from "@/components/dashboard/kpi-card";
import { PerformanceArea, StatusDonut, SpecialtyBars, CampaignBars } from "@/components/dashboard/charts";
import { LEAD_STATUS_META } from "@/lib/constants";
import { formatCurrency, formatPercent } from "@/lib/utils";
import type { Role } from "@prisma/client";

export default async function AnalyticsPage() {
  const session = await auth();
  const role = session?.user?.role as Role | undefined;
  if (!can(role, "analytics.read")) redirect("/dashboard");

  // Aggregate (with safe fallbacks if DB is empty)
  let leads: any[] = [], deals: any[] = [], calls: any[] = [], campaigns: any[] = [];
  try {
    [leads, deals, calls, campaigns] = await Promise.all([
      prisma.lead.findMany({ select: { status: true, specialty: true, region: true, score: true, source: true, createdAt: true } }),
      prisma.deal.findMany({ select: { stage: true, value: true, probability: true, createdAt: true, expectedCloseAt: true } }),
      prisma.call.findMany({ select: { outcome: true, createdAt: true, userId: true } }),
      prisma.campaign.findMany({ select: { name: true, sentCount: true, openCount: true, replyCount: true, meetingsBooked: true } }),
    ]);
  } catch {
    /* db not ready */
  }

  // Totals
  const totalLeads = leads.length;
  const won = deals.filter((d) => d.stage === "WON");
  const wonValue = won.reduce((s, d) => s + d.value, 0);
  const openPipeline = deals.filter((d) => d.stage !== "WON" && d.stage !== "LOST").reduce((s, d) => s + d.value, 0);
  const weighted = deals.filter((d) => d.stage !== "WON" && d.stage !== "LOST").reduce((s, d) => s + (d.value * d.probability) / 100, 0);
  const conversion = totalLeads ? (won.length / totalLeads) * 100 : 0;
  const totalCalls = calls.length;
  const meetingsFromCalls = calls.filter((c) => c.outcome === "MEETING_BOOKED").length;
  const connectedRate = totalCalls
    ? (calls.filter((c) => ["CONNECTED", "INTERESTED", "MEETING_BOOKED"].includes(c.outcome)).length / totalCalls) * 100
    : 0;

  // 8-week timeline (leads / meetings / deals won)
  const weeks: { name: string; leads: number; meetings: number; deals: number; start: number }[] = [];
  const now = new Date();
  for (let i = 7; i >= 0; i--) {
    const d = new Date(now);
    d.setDate(d.getDate() - i * 7);
    const start = new Date(d);
    start.setHours(0, 0, 0, 0);
    weeks.push({
      name: `S${start.getDate()}/${start.getMonth() + 1}`,
      leads: 0,
      meetings: 0,
      deals: 0,
      start: start.getTime(),
    });
  }
  const weekIndex = (ts: number) => {
    for (let i = weeks.length - 1; i >= 0; i--) if (ts >= weeks[i].start) return i;
    return -1;
  };
  leads.forEach((l) => { const i = weekIndex(new Date(l.createdAt).getTime()); if (i >= 0) weeks[i].leads++; });
  calls.forEach((c) => { if (c.outcome !== "MEETING_BOOKED") return; const i = weekIndex(new Date(c.createdAt).getTime()); if (i >= 0) weeks[i].meetings++; });
  won.forEach((d) => { const i = weekIndex(new Date(d.createdAt).getTime()); if (i >= 0) weeks[i].deals++; });

  // Status donut
  const statusCounts: Record<string, number> = {};
  leads.forEach((l) => (statusCounts[l.status] = (statusCounts[l.status] ?? 0) + 1));
  const statusData = Object.entries(statusCounts).map(([k, v]) => ({
    name: LEAD_STATUS_META[k as keyof typeof LEAD_STATUS_META]?.label ?? k,
    value: v,
  }));

  // Specialty bars
  const specialtyCounts: Record<string, number> = {};
  leads.forEach((l) => { if (l.specialty) specialtyCounts[l.specialty] = (specialtyCounts[l.specialty] ?? 0) + 1; });
  const specialtyData = Object.entries(specialtyCounts)
    .map(([name, value]) => ({ name, value }))
    .sort((a, b) => b.value - a.value)
    .slice(0, 8);

  // Region bars
  const regionCounts: Record<string, number> = {};
  leads.forEach((l) => { if (l.region) regionCounts[l.region] = (regionCounts[l.region] ?? 0) + 1; });
  const regionData = Object.entries(regionCounts)
    .map(([name, value]) => ({ name, value }))
    .sort((a, b) => b.value - a.value)
    .slice(0, 8);

  // Source counts
  const sourceCounts: Record<string, number> = {};
  leads.forEach((l) => { if (l.source) sourceCounts[l.source] = (sourceCounts[l.source] ?? 0) + 1; });
  const sourceData = Object.entries(sourceCounts).map(([name, value]) => ({ name, value }));

  // Campaign bars
  const campaignData = campaigns.slice(0, 6).map((c) => ({
    name: c.name.length > 18 ? c.name.slice(0, 16) + "…" : c.name,
    sent: c.sentCount,
    opened: c.openCount,
    replied: c.replyCount,
  }));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-semibold tracking-tight">Analytics</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Vision globale de la performance commerciale B2B
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard icon={Users} label="Total leads" value={totalLeads} format="number" />
        <KpiCard icon={Target} label="Conversion" value={formatPercent(conversion)} accent="gold" />
        <KpiCard icon={TrendingUp} label="Revenue Won" value={formatCurrency(wonValue)} accent="emerald" />
        <KpiCard icon={Activity} label="Pipeline pondéré" value={formatCurrency(weighted)} accent="sky" />
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Performance hebdomadaire</CardTitle>
          <CardDescription>Leads, meetings et deals won sur 8 semaines</CardDescription>
        </CardHeader>
        <CardContent>
          <PerformanceArea data={weeks.map(({ name, leads, meetings, deals }) => ({ name, leads, meetings, deals }))} />
        </CardContent>
      </Card>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Top secteurs</CardTitle>
            <CardDescription>Distribution des prospects par secteur</CardDescription>
          </CardHeader>
          <CardContent>
            {specialtyData.length > 0 ? <SpecialtyBars data={specialtyData} /> : <EmptyChart />}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Statuts des leads</CardTitle>
          </CardHeader>
          <CardContent>
            {statusData.length > 0 ? <StatusDonut data={statusData} /> : <EmptyChart />}
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Top régions</CardTitle>
          </CardHeader>
          <CardContent>
            {regionData.length > 0 ? <SpecialtyBars data={regionData} /> : <EmptyChart />}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Sources d'acquisition</CardTitle>
          </CardHeader>
          <CardContent>
            {sourceData.length > 0 ? <StatusDonut data={sourceData} /> : <EmptyChart />}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Performance des campagnes</CardTitle>
          <CardDescription>Sent vs opened vs replied</CardDescription>
        </CardHeader>
        <CardContent>
          {campaignData.length > 0 ? <CampaignBars data={campaignData} /> : <EmptyChart />}
        </CardContent>
      </Card>

      <div className="grid gap-4 sm:grid-cols-3">
        <KpiCard icon={Phone} label="Appels passés" value={totalCalls} />
        <KpiCard icon={CalendarCheck2} label="Meetings bookés (calls)" value={meetingsFromCalls} accent="emerald" />
        <KpiCard icon={BarChart3} label="Connect rate" value={formatPercent(connectedRate)} accent="gold" />
      </div>
    </div>
  );
}

function EmptyChart() {
  return (
    <div className="flex h-[240px] items-center justify-center text-sm text-muted-foreground">
      Pas encore assez de données
    </div>
  );
}
