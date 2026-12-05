import Link from "next/link";
import { ArrowRight, Plane } from "lucide-react";
import { prisma } from "@/lib/db";
import { auth } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { PANEL_SELECT } from "@/lib/compliance";
import { coverage } from "@/lib/compliance-core";
import { DRONE_STATUS_META } from "@/lib/drones";
import { DroneDialog } from "@/components/compliance/drone-dialog";
import { Ring, fmtDate } from "@/components/compliance/state-pill";
import type { Role } from "@prisma/client";

/** Flotte : identifiants, état, révisions et documents de chaque drone. */
export default async function DronesPage() {
  const session = await auth();
  const manage = can(session?.user?.role as Role | undefined, "compliance.manage");
  const drones = await prisma.drone.findMany({
    orderBy: [{ status: "asc" }, { name: "asc" }],
    select: { id: true, name: true, manufacturer: true, model: true, registrationNo: true, classMark: true, status: true, flightHours: true, nextMaintenanceAt: true, documents: { where: { status: { not: "ARCHIVED" } }, select: PANEL_SELECT }, _count: { select: { interventions: true } } },
  }).catch(() => []);
  return (
    <div className="space-y-4">
      <div className="flex justify-end">{manage && <DroneDialog />}</div>
      {drones.length === 0 && <p className="rounded-xl border border-dashed border-black/10 p-6 text-center text-sm text-muted-foreground">Aucun drone pour l’instant. Ajoutez chaque appareil : n° d’enregistrement, signalement électronique, révisions et assurance seront suivis, et chaque chantier saura avec quel drone il vole.</p>}
      <div className="grid gap-3 md:grid-cols-2">
        {drones.map((d) => {
          const c = coverage("DRONE", d.documents);
          const st = DRONE_STATUS_META[d.status];
          const maintenanceLate = d.nextMaintenanceAt && d.nextMaintenanceAt < new Date();
          return (
            <Link key={d.id} href={`/conformite/drones/${d.id}`} className="flex items-center gap-4 rounded-xl border border-black/5 bg-card p-4 hover:border-gold-500/30">
              <Ring percent={c.percent} />
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-2 font-medium"><Plane className="h-4 w-4 text-muted-foreground" /> {d.name} <span className={`rounded px-1.5 py-0.5 text-[10px] ${st.tone}`}>{st.label}</span></p>
                <p className="truncate text-xs text-muted-foreground">{[d.manufacturer, d.model, d.classMark, d.registrationNo && `n° ${d.registrationNo}`].filter(Boolean).join(" · ") || "Identifiants à compléter"}</p>
                <p className={`text-xs ${maintenanceLate ? "text-rose-700" : "text-muted-foreground"}`}>{Math.round(d.flightHours)} h de vol · {d._count.interventions} chantier(s){d.nextMaintenanceAt ? ` · révision ${maintenanceLate ? "dépassée depuis" : "le"} ${fmtDate(d.nextMaintenanceAt)}` : ""}</p>
              </div>
              <ArrowRight className="h-4 w-4 text-muted-foreground" />
            </Link>
          );
        })}
      </div>
    </div>
  );
}
