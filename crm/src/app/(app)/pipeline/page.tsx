import { redirect } from "next/navigation";
import { TrendingUp, Target, Wallet, BarChart3 } from "lucide-react";
import { prisma } from "@/lib/db";
import { auth } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { KpiCard } from "@/components/dashboard/kpi-card";
import { Kanban } from "@/components/pipeline/kanban";
import { CreateDealButton } from "@/components/pipeline/create-deal-dialog";
import { formatCurrency } from "@/lib/utils";
import type { Role } from "@prisma/client";

export default async function PipelinePage() {
  const session = await auth();
  const role = session?.user?.role as Role | undefined;
  if (!can(role, "deal.read")) redirect("/dashboard");

  let deals: any[] = [];
  try {
    deals = await prisma.deal.findMany({
      orderBy: [{ stage: "asc" }, { position: "asc" }],
      include: {
        lead: { select: { id: true, firstName: true, lastName: true } },
        company: { select: { id: true, name: true } },
        owner: { select: { name: true, image: true } },
        tasks: {
          where: { status: { in: ["TODO", "IN_PROGRESS"] } },
          orderBy: [{ dueAt: { sort: "asc", nulls: "last" } }, { createdAt: "asc" }],
        },
      },
    });
  } catch {
    deals = [];
  }

  const open = deals.filter((d) => d.stage !== "WON" && d.stage !== "LOST");
  const totalPipeline = open.reduce((s, d) => s + d.value, 0);
  const weighted = open.reduce((s, d) => s + (d.value * d.probability) / 100, 0);
  const won = deals.filter((d) => d.stage === "WON");
  const wonValue = won.reduce((s, d) => s + d.value, 0);
  const conversionRate = deals.length
    ? Math.round((won.length / deals.length) * 100)
    : 0;

  return (
    <div className="space-y-6">
      <div className="flex items-end justify-between">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight">Pipeline</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Kanban opportunités — glisse-dépose pour faire avancer les deals
          </p>
        </div>
        <CreateDealButton canCreate={can(role, "deal.write")} />
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard
          icon={Wallet}
          label="Pipeline ouvert"
          value={formatCurrency(totalPipeline)}
          hint={`${open.length} deals actifs`}
        />
        <KpiCard
          icon={Target}
          label="Pondéré (×prob.)"
          value={formatCurrency(weighted)}
          hint="Projection réaliste"
          accent="gold"
        />
        <KpiCard
          icon={TrendingUp}
          label="Won"
          value={formatCurrency(wonValue)}
          hint={`${won.length} closures`}
        />
        <KpiCard
          icon={BarChart3}
          label="Conversion"
          value={`${conversionRate}%`}
          hint="All-time win rate"
        />
      </div>

      <Kanban initial={deals} canEdit={can(role, "deal.write")} canManageTasks={can(role, "task.write")} />
    </div>
  );
}
