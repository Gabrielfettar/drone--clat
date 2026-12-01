import Link from "next/link";
import { ArrowLeft, Ban, Clock, FileText } from "lucide-react";
import { DosageCalculator, ProcessSteps } from "@/components/field/process-guide";
import { RULES } from "@/lib/field-process";

export const metadata = { title: "Process d’intervention — Drone Éclat" };

/** Process d’intervention des dronistes : à lire en 5 minutes, à cocher sur le téléphone. */
export default async function ProcessPage({ searchParams }: { searchParams: Promise<{ m2?: string; chantier?: string }> }) {
  const { m2, chantier } = await searchParams;
  const surface = Number(m2);
  return (
    <div className="space-y-6 pb-10">
      <Link href={chantier ? `/mes-chantiers/${encodeURIComponent(chantier)}` : "/mes-chantiers"} className="inline-flex items-center gap-1.5 text-xs text-muted-foreground"><ArrowLeft className="h-3.5 w-3.5" /> {chantier ? "Retour au chantier" : "Mes chantiers"}</Link>

      <header className="overflow-hidden rounded-2xl bg-navy-gradient p-5 text-white">
        <h1 className="font-display text-2xl font-semibold leading-tight">Le process d’intervention Drone Éclat</h1>
        <p className="mt-2 text-sm text-navy-100">De la veille au rangement du Kangoo. Lis-le une fois en entier, puis coche au fur et à mesure le jour du chantier.</p>
        <p className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-xs"><Clock className="h-3.5 w-3.5" /> 5 minutes de lecture</p>
        <nav className="mt-4 flex flex-wrap gap-2 text-xs" aria-label="Aller à">
          <a href="#regles" className="rounded-full bg-white px-3 py-1.5 font-medium text-navy-900">Règles d’or</a>
          <a href="#etapes" className="rounded-full bg-white/15 px-3 py-1.5">Les 9 étapes</a>
          <a href="#dosage" className="rounded-full bg-white/15 px-3 py-1.5">Calcul des produits</a>
        </nav>
      </header>

      <section id="regles" className="scroll-mt-32 rounded-xl border border-red-200 bg-red-50 p-4">
        <h2 className="flex items-center gap-2 font-display text-base font-semibold text-red-900"><Ban className="h-4 w-4" /> Les 6 règles d’or</h2>
        <ul className="mt-2 space-y-1.5">
          {RULES.map((r) => <li key={r} className="flex gap-2 text-sm text-red-950"><span aria-hidden="true" className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-red-600" />{r}</li>)}
        </ul>
      </section>

      <section id="etapes" className="scroll-mt-32 space-y-2">
        <h2 className="font-display text-lg font-semibold">Les 9 étapes</h2>
        <ProcessSteps scope={chantier ?? "general"} />
      </section>

      <section id="dosage" className="scroll-mt-32 space-y-2">
        <h2 className="font-display text-lg font-semibold">Combien de produit ?</h2>
        <p className="text-sm text-muted-foreground">Le calcul suit les fiches Dalep : 1 L de vert + 7 L d’eau, 0,5 L de mélange par m² ; bleu pur, 0,2 L par m². Arrondi au demi-litre au-dessus.</p>
        <DosageCalculator initialM2={Number.isFinite(surface) && surface > 0 ? surface : undefined} />
      </section>

      <section className="space-y-2 rounded-xl border border-black/5 bg-card p-4 text-sm">
        <p className="font-semibold">Si la fiche chantier dit autre chose, c’est la fiche chantier qui compte.</p>
        <p className="text-muted-foreground">Par exemple un mélange en un seul passage (1 L de vert + 7 L d’eau + 1 L de bleu) : seulement si le responsable l’a noté dans « Produit(s) et dosage ».</p>
        <div className="flex flex-wrap gap-x-4 gap-y-1 pt-1 text-xs">
          <a className="inline-flex items-center gap-1 text-sky-700" href="https://dalep.net/wp-content/uploads/produits_ft/ft-dalep-2100.pdf" target="_blank" rel="noreferrer"><FileText className="h-3.5 w-3.5" /> Fiche Dalep 2100 (vert)</a>
          <a className="inline-flex items-center gap-1 text-sky-700" href="https://dalep.net/wp-content/uploads/produits_ft/ft-d-21.pdf" target="_blank" rel="noreferrer"><FileText className="h-3.5 w-3.5" /> Fiche D21 (bleu)</a>
        </div>
      </section>
    </div>
  );
}
