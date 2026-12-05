import Link from "next/link";
import { CalendarClock, Check, CloudRain, FileSignature, MapPin, MessageCircle, Phone } from "lucide-react";
import { prisma } from "@/lib/db";
import { auth } from "@/lib/auth";
import { companyIdentity } from "@/lib/quotes";

const eur = (cents: number) => (cents / 100).toLocaleString("fr-FR", { style: "currency", currency: "EUR" });
const fmtDay = (d: Date) => d.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", timeZone: "Europe/Paris" });
const fmtTime = (d: Date) => d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Paris" });

const STEPS = ["Devis accepté", "Date fixée", "Intervention", "Terminé"] as const;
function stepOf(status: string) {
  switch (status) {
    case "TO_SCHEDULE": return 0;
    case "SCHEDULED": case "WEATHER_HOLD": return 1;
    case "IN_PROGRESS": return 2;
    default: return 3;
  }
}
const QUOTE_LABEL: Record<string, string> = { SENT: "À signer", ACCEPTED: "Accepté", DECLINED: "Refusé" };

/** Suivi du client : chantiers et leur avancement, devis à signer. */
export default async function ClientHome() {
  const session = await auth();
  const me = await prisma.user.findUnique({ where: { id: session!.user.id }, select: { clientLead: { select: { id: true, firstName: true } } } });
  const lead = me!.clientLead!;
  const [jobs, quotes] = await Promise.all([
    prisma.intervention.findMany({ where: { leadId: lead.id, status: { not: "CANCELED" } }, orderBy: [{ scheduledAt: "desc" }], take: 20, select: { id: true, number: true, title: true, status: true, services: true, surfaceM2: true, scheduledAt: true, durationMin: true, address: true, postalCode: true, city: true, doneAt: true } }),
    prisma.quote.findMany({ where: { leadId: lead.id, status: { in: ["SENT", "ACCEPTED", "DECLINED"] } }, orderBy: { createdAt: "desc" }, take: 20, select: { id: true, number: true, title: true, status: true, totalTtcCents: true, validUntil: true, publicToken: true, sentAt: true } }),
  ]);
  const company = companyIdentity();
  const toSign = quotes.filter((q) => q.status === "SENT" && q.validUntil > new Date());

  return (
    <div className="space-y-7">
      <div>
        <h1 className="font-display text-2xl font-semibold tracking-tight">Bonjour {lead.firstName}</h1>
        <p className="text-sm text-muted-foreground">{jobs.length ? "Voici où en est votre chantier." : toSign.length ? "Votre devis vous attend." : "Votre dossier Drone Éclat."}</p>
      </div>

      {toSign.map((q) => (
        <Link key={q.id} href={`/devis/${q.publicToken}`} className="flex items-center gap-4 rounded-2xl bg-navy-900 p-5 text-white">
          <FileSignature className="h-7 w-7 shrink-0 text-gold-300" />
          <span className="min-w-0 flex-1"><span className="block font-semibold">Devis {q.number} à valider</span><span className="block text-sm text-navy-200">{q.title} · {eur(q.totalTtcCents)} TTC · valable jusqu’au {q.validUntil.toLocaleDateString("fr-FR")}</span></span>
          <span className="rounded-full bg-white px-3 py-1 text-xs font-semibold text-navy-900">Voir et signer</span>
        </Link>
      ))}

      {jobs.map((j) => {
        const step = stepOf(j.status);
        return (
          <section key={j.id} className="space-y-4 rounded-2xl border border-black/5 bg-card p-5 shadow-sm">
            <div>
              <p className="text-xs uppercase tracking-wider text-muted-foreground">Chantier n° {j.number}</p>
              <h2 className="font-display text-lg font-semibold">{j.title}</h2>
              <p className="text-sm text-muted-foreground">{[j.services.join(", "), j.surfaceM2 ? `${j.surfaceM2} m²` : null].filter(Boolean).join(" · ")}</p>
            </div>
            <ol className="grid grid-cols-4 gap-2" aria-label="Avancement">
              {STEPS.map((s, n) => (
                <li key={s} className="space-y-1.5">
                  <div className={`h-1.5 rounded-full ${n <= step ? "bg-gold-500" : "bg-black/10"}`} />
                  <p className={`flex items-center gap-1 text-[11px] ${n <= step ? "text-foreground" : "text-muted-foreground"}`}>{n < step && <Check className="h-3 w-3 text-gold-500" />}{s}</p>
                </li>
              ))}
            </ol>
            {j.status === "WEATHER_HOLD" && <p className="flex items-center gap-2 rounded-lg bg-amber-500/10 p-3 text-sm text-amber-900"><CloudRain className="h-4 w-4" /> Reporté à cause de la météo (vent, pluie ou gel) : nous vous proposons une nouvelle date très vite.</p>}
            <div className="grid gap-2 text-sm sm:grid-cols-2">
              <p className="flex items-start gap-2"><CalendarClock className="mt-0.5 h-4 w-4 text-muted-foreground" />{j.doneAt ? `Réalisé le ${fmtDay(j.doneAt)}` : j.scheduledAt ? <span>{fmtDay(j.scheduledAt)}<span className="block text-muted-foreground">arrivée vers {fmtTime(j.scheduledAt)}</span></span> : "Date en cours de planification"}</p>
              {(j.address || j.city) && <p className="flex items-start gap-2"><MapPin className="mt-0.5 h-4 w-4 text-muted-foreground" />{[j.address, j.postalCode, j.city].filter(Boolean).join(" ")}</p>}
            </div>
            {step === 1 && <p className="text-xs text-muted-foreground">La veille, merci de dégager l’accès au pied de la maison et de rentrer les véhicules proches. Rien d’autre à préparer.</p>}
          </section>
        );
      })}

      {quotes.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Mes devis</h2>
          <div className="divide-y divide-black/5 rounded-2xl border border-black/5 bg-card">
            {quotes.map((q) => (
              <Link key={q.id} href={`/devis/${q.publicToken}`} className="flex items-center justify-between gap-3 px-4 py-3 text-sm hover:bg-black/[0.02]">
                <span className="min-w-0"><span className="block font-medium">{q.number}</span><span className="block truncate text-xs text-muted-foreground">{q.title}</span></span>
                <span className="text-right"><span className="block">{eur(q.totalTtcCents)}</span><span className="text-xs text-muted-foreground">{QUOTE_LABEL[q.status]}</span></span>
              </Link>
            ))}
          </div>
        </section>
      )}

      {!jobs.length && !quotes.length && <p className="rounded-2xl border border-dashed border-black/10 p-6 text-center text-sm text-muted-foreground">Votre devis et votre chantier apparaîtront ici dès qu’ils seront prêts.</p>}

      <section className="flex flex-wrap gap-3">
        <Link href="/espace-client/messages" className="flex flex-1 items-center gap-3 rounded-2xl border border-black/5 bg-card p-4 text-sm hover:border-gold-500/30"><MessageCircle className="h-5 w-5 text-gold-500" /> Écrire à l’équipe</Link>
        {company.phone && <a href={`tel:${company.phone}`} className="flex flex-1 items-center gap-3 rounded-2xl border border-black/5 bg-card p-4 text-sm hover:border-gold-500/30"><Phone className="h-5 w-5 text-gold-500" /> {company.phone}</a>}
      </section>
    </div>
  );
}
