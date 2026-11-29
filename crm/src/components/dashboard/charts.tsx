"use client";
import * as React from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

const GOLD = "#0091EB";
const GOLD_LIGHT = "#6CC2F7";
const NAVY = "#0A1F37";
const EMERALD = "#34d399";
const VIOLET = "#a78bfa";
const ROSE = "#fb7185";
const SKY = "#38bdf8";

export const CHART_PALETTE = [GOLD, NAVY, EMERALD, VIOLET, SKY, ROSE];

const tooltipStyle = {
  background: "rgba(12, 26, 64, 0.92)",
  backdropFilter: "blur(12px)",
  border: "1px solid rgba(255,255,255,0.10)",
  borderRadius: 12,
  fontSize: 12,
  padding: "8px 10px",
  color: "white",
};

export function PerformanceArea({
  data,
}: {
  data: { name: string; leads: number; meetings: number; deals: number }[];
}) {
  return (
    <ResponsiveContainer width="100%" height={280}>
      <AreaChart data={data} margin={{ top: 10, right: 16, left: -10, bottom: 0 }}>
        <defs>
          <linearGradient id="gLeads" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={GOLD} stopOpacity={0.55} />
            <stop offset="100%" stopColor={GOLD} stopOpacity={0} />
          </linearGradient>
          <linearGradient id="gMeetings" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={NAVY} stopOpacity={0.55} />
            <stop offset="100%" stopColor={NAVY} stopOpacity={0} />
          </linearGradient>
          <linearGradient id="gDeals" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={EMERALD} stopOpacity={0.55} />
            <stop offset="100%" stopColor={EMERALD} stopOpacity={0} />
          </linearGradient>
        </defs>
        <CartesianGrid stroke="rgba(255,255,255,0.05)" vertical={false} />
        <XAxis dataKey="name" stroke="rgba(255,255,255,0.4)" tickLine={false} axisLine={false} fontSize={11} />
        <YAxis stroke="rgba(255,255,255,0.4)" tickLine={false} axisLine={false} fontSize={11} />
        <Tooltip contentStyle={tooltipStyle} cursor={{ stroke: "rgba(226,177,58,0.25)", strokeWidth: 1 }} />
        <Legend iconType="circle" wrapperStyle={{ fontSize: 11, color: "rgba(255,255,255,0.7)" }} />
        <Area type="monotone" dataKey="leads"    stroke={GOLD}    strokeWidth={2} fill="url(#gLeads)"    name="Leads" />
        <Area type="monotone" dataKey="meetings" stroke={NAVY}    strokeWidth={2} fill="url(#gMeetings)" name="Meetings" />
        <Area type="monotone" dataKey="deals"    stroke={EMERALD} strokeWidth={2} fill="url(#gDeals)"    name="Deals Won" />
      </AreaChart>
    </ResponsiveContainer>
  );
}

export function StatusDonut({ data }: { data: { name: string; value: number; color?: string }[] }) {
  return (
    <ResponsiveContainer width="100%" height={240}>
      <PieChart>
        <Tooltip contentStyle={tooltipStyle} />
        <Pie
          data={data}
          dataKey="value"
          nameKey="name"
          innerRadius={55}
          outerRadius={90}
          paddingAngle={2}
          stroke="rgba(255,255,255,0.04)"
        >
          {data.map((d, i) => (
            <Cell key={i} fill={d.color ?? CHART_PALETTE[i % CHART_PALETTE.length]} />
          ))}
        </Pie>
      </PieChart>
    </ResponsiveContainer>
  );
}

export function SpecialtyBars({ data }: { data: { name: string; value: number }[] }) {
  return (
    <ResponsiveContainer width="100%" height={280}>
      <BarChart data={data} margin={{ top: 10, right: 16, left: -10, bottom: 0 }} barSize={18}>
        <defs>
          <linearGradient id="gBar" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={GOLD_LIGHT} stopOpacity={1} />
            <stop offset="100%" stopColor={GOLD} stopOpacity={0.6} />
          </linearGradient>
        </defs>
        <CartesianGrid stroke="rgba(255,255,255,0.05)" vertical={false} />
        <XAxis dataKey="name" stroke="rgba(255,255,255,0.4)" tickLine={false} axisLine={false} fontSize={11} interval={0} angle={-12} dy={6} />
        <YAxis stroke="rgba(255,255,255,0.4)" tickLine={false} axisLine={false} fontSize={11} />
        <Tooltip contentStyle={tooltipStyle} cursor={{ fill: "rgba(255,255,255,0.03)" }} />
        <Bar dataKey="value" fill="url(#gBar)" radius={[6, 6, 0, 0]} />
      </BarChart>
    </ResponsiveContainer>
  );
}

export function CampaignBars({
  data,
}: {
  data: { name: string; sent: number; opened: number; replied: number }[];
}) {
  return (
    <ResponsiveContainer width="100%" height={280}>
      <BarChart data={data} margin={{ top: 10, right: 16, left: -10, bottom: 0 }} barSize={14}>
        <CartesianGrid stroke="rgba(255,255,255,0.05)" vertical={false} />
        <XAxis dataKey="name" stroke="rgba(255,255,255,0.4)" tickLine={false} axisLine={false} fontSize={11} />
        <YAxis stroke="rgba(255,255,255,0.4)" tickLine={false} axisLine={false} fontSize={11} />
        <Tooltip contentStyle={tooltipStyle} cursor={{ fill: "rgba(255,255,255,0.03)" }} />
        <Legend iconType="circle" wrapperStyle={{ fontSize: 11, color: "rgba(255,255,255,0.7)" }} />
        <Bar dataKey="sent"    name="Sent"    fill={NAVY}    radius={[4, 4, 0, 0]} />
        <Bar dataKey="opened"  name="Opened"  fill={GOLD}    radius={[4, 4, 0, 0]} />
        <Bar dataKey="replied" name="Replied" fill={EMERALD} radius={[4, 4, 0, 0]} />
      </BarChart>
    </ResponsiveContainer>
  );
}
