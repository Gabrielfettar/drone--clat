import Link from "next/link";
import { ArrowRight, HardHat } from "lucide-react";
import { prisma } from "@/lib/db";
import { PANEL_SELECT } from "@/lib/compliance";
import { coverage } from "@/lib/compliance-core";
import { Ring, StatePill } from "@/components/compliance/state-pill";

/** Dossiers des pilotes, équipiers et prestataires. */
export default async function PilotsCompliancePage() {
  const people = await prisma.user.findMany({
    where: { role: { in: ["FIELD", "OPERATOR"] } },
    orderBy: [{ isActive: "desc" }, { name: "asc" }],
    select: { id: true, name: true, title: true, isActive: true, isContractor: true, contractorCompany: true, complianceDocs: { where: { status: { not: "ARCHIVED" } }, select: PANEL_SELECT } },
  }).catch(() => []);
  if (!people.length) return <p className="rounded-xl border border-dashed border-black/10 p-6 text-sm text-muted-foreground">Aucun profil terrain. Créez-les dans <Link href="/team" className="underline">Équipes terrain</Link> : chacun pourra déposer ses documents depuis son téléphone.</p>;
  return (
    <div className="grid gap-3 md:grid-cols-2">
      {people.map((p) => {
        const c = coverage("PERSON", p.complianceDocs, { isContractor: p.isContractor });
        const pending = p.complianceDocs.filter((d) => d.status === "PENDING").length;
        return (
          <Link key={p.id} href={`/conformite/pilotes/${p.id}`} className={`flex items-center gap-4 rounded-xl border border-black/5 bg-card p-4 hover:border-gold-500/30 ${p.isActive ? "" : "opacity-60"}`}>
            <Ring percent={c.percent} />
            <div className="min-w-0 flex-1">
              <p className="flex items-center gap-2 font-medium"><HardHat className="h-4 w-4 text-muted-foreground" /> {p.name}</p>
              <p className="truncate text-xs text-muted-foreground">{[p.title, p.isContractor ? `prestataire${p.contractorCompany ? ` · ${p.contractorCompany}` : ""}` : "salarié"].filter(Boolean).join(" · ")}</p>
              <div className="mt-1.5 flex flex-wrap gap-1">
                {pending > 0 && <StatePill state="pending" />}
                {c.problems.slice(0, 3).map((r) => <span key={r.kind.id} className="rounded bg-black/[0.04] px-1.5 py-0.5 text-[10px] text-muted-foreground">{r.kind.label.split("(")[0].trim()}</span>)}
                {c.problems.length > 3 && <span className="text-[10px] text-muted-foreground">+{c.problems.length - 3}</span>}
              </div>
            </div>
            <ArrowRight className="h-4 w-4 text-muted-foreground" />
          </Link>
        );
      })}
    </div>
  );
}
