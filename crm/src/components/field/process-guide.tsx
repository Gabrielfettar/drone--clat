"use client";

import * as React from "react";
import { Check, Copy, RotateCcw } from "lucide-react";
import { DALEP_BLEU, DALEP_VERT, departureSms, litres, planForSurface, planForTank } from "@/lib/field-process";

/* ------------------------------------------------------------------ */
/* Étapes du process (le texte est volontairement court et direct)      */
/* ------------------------------------------------------------------ */

export type Step = { id: string; when: string; title: string; why: string; items: string[] };

export const STEPS: Step[] = [
  {
    id: "veille",
    when: "La veille",
    title: "Je vérifie la météo et la fiche chantier",
    why: "Un chantier raté à cause de la pluie, c’est un client déçu et du produit perdu.",
    items: [
      "Pas de pluie prévue pendant le traitement ni dans les 2 h après (Dalep vert)",
      "Si on passe le Dalep bleu : pas de pluie pendant les 24 h qui suivent",
      "Pas de gel : on ne traite jamais par temps de gel",
      "Vent dans les limites du drone, sinon on reporte",
      "Je relis la fiche chantier : adresse, surface, zone de vol, autorisation, consignes",
      "Batteries du drone, de la radiocommande et du téléphone en charge",
    ],
  },
  {
    id: "client-veille",
    when: "La veille",
    title: "J’appelle le client",
    why: "Le client prépare la maison, on gagne 30 minutes sur place.",
    items: [
      "Je confirme le jour et l’heure d’arrivée",
      "Voitures déplacées loin de la maison (projections)",
      "Fenêtres et velux fermés, linge et coussins rentrés",
      "Enfants et animaux à l’intérieur pendant le traitement",
      "Bassin, récupérateur d’eau ou citerne : on le couvre ou on le débranche",
      "Je préviens : la mousse meurt tout de suite, mais elle part avec les pluies en 2 à 12 mois",
    ],
  },
  {
    id: "kangoo",
    when: "Le matin",
    title: "Je charge le Kangoo",
    why: "Ce qui manque sur place, c’est un aller-retour et un retard.",
    items: [
      "Drone, radiocommande, batteries chargées, chargeur",
      "Dalep vert (2100) et Dalep bleu (D21) en quantité suffisante (voir le calcul plus bas)",
      "Eau claire en jerricans pour la dilution",
      "Doseur gradué, entonnoir, seau de mélange",
      "Gants, lunettes, masque",
      "Bâches de protection, ruban de balisage, plots",
      "Bidons debout, bouchons serrés, calés : jamais de produit dans la cabine",
    ],
  },
  {
    id: "tenue",
    when: "Le matin",
    title: "Je m’habille en Drone Éclat",
    why: "Le client juge l’entreprise en 5 secondes, en nous voyant sortir du Kangoo.",
    items: [
      "Tenue Drone Éclat complète, propre",
      "Chaussures fermées",
      "Gants, lunettes et masque prêts pour le moment du mélange",
    ],
  },
  {
    id: "depart",
    when: "Avant de partir",
    title: "Je préviens le client que j’arrive",
    why: "Le client est là, le portail est ouvert, personne n’attend.",
    items: [
      "J’envoie le SMS « je suis en route » (bouton sur la fiche chantier) ou j’appelle",
      "Je donne l’heure d’arrivée réelle",
      "Si je suis en retard de plus de 15 min, je rappelle",
    ],
  },
  {
    id: "arrivee",
    when: "Sur place",
    title: "Je me présente, je protège, je photographie",
    why: "Les photos avant protègent l’entreprise et servent au rapport client.",
    items: [
      "Je me présente au client et je fais le tour de la maison avec lui",
      "Photos AVANT : chaque pan de toit, vue d’ensemble, défauts déjà présents (tuile cassée…)",
      "Je protège plantes, vitres, voitures, mobilier, métal et plastique (bâches)",
      "Je balise la zone sous le vol : personne dessous pendant le traitement",
      "Je vérifie que le toit est sec. Mousses très épaisses : je préviens le responsable",
    ],
  },
  {
    id: "vert",
    when: "Traitement",
    title: "Dalep vert : je dilue et je traite",
    why: "Le bon dosage, c’est le bon résultat. Plus de produit ne marche pas mieux.",
    items: [
      "Je mets gants, lunettes, masque",
      "J’agite le bidon vert",
      "1 L de Dalep vert + 7 L d’eau (voir le schéma et le calcul)",
      "Je pulvérise uniformément : le toit doit être bien mouillé (0,5 L de mélange par m²)",
      "Mousses dures et rases : une deuxième passe",
      "Je ne rince pas. Jamais.",
    ],
  },
  {
    id: "bleu",
    when: "Protection",
    title: "Dalep bleu : je protège (pur)",
    why: "L’hydrofuge fait durer le traitement et empêche l’eau de rentrer.",
    items: [
      "Le Dalep bleu ne se dilue pas : il s’utilise pur",
      "Seulement sur un toit sec : en général le lendemain du Dalep vert (environ 24 h)",
      "0,2 L par m², pulvérisation basse pression",
      "24 h sans pluie après",
    ],
  },
  {
    id: "fin",
    when: "Fin de chantier",
    title: "Je range, je photographie, je rends compte",
    why: "Le chantier n’est fini que quand c’est noté dans l’appli.",
    items: [
      "Photos APRÈS sous les mêmes angles que les photos avant",
      "J’enlève bâches et balisage, rien ne traîne chez le client",
      "Je rince le matériel à l’eau claire (pas sur les plantes du client)",
      "Je fais le tour avec le client et je lui rappelle : 2 à 12 mois pour que la mousse disparaisse",
      "Compte rendu + liens photos dans la fiche chantier, puis « Chantier terminé »",
      "Je range le Kangoo : bidons fermés, debout, calés",
    ],
  },
];



/* ------------------------------------------------------------------ */
/* Cases à cocher (gardées sur ce téléphone, remises à zéro chaque jour) */
/* ------------------------------------------------------------------ */

const today = () => new Date().toISOString().slice(0, 10);
const storeKey = (scope: string) => `drone-eclat:process:${scope}:${today()}`;

function useChecks(scope: string) {
  const [checked, setChecked] = React.useState<Record<string, boolean>>({});
  React.useEffect(() => {
    try { setChecked(JSON.parse(localStorage.getItem(storeKey(scope)) ?? "{}")); } catch { /* pas de stockage */ }
  }, [scope]);
  const toggle = (k: string) => setChecked((c) => {
    const next = { ...c, [k]: !c[k] };
    try { localStorage.setItem(storeKey(scope), JSON.stringify(next)); } catch { /* pas de stockage */ }
    return next;
  });
  const reset = () => { setChecked({}); try { localStorage.removeItem(storeKey(scope)); } catch { /* */ } };
  return { checked, toggle, reset };
}

export function ProcessSteps({ scope }: { scope: string }) {
  const { checked, toggle, reset } = useChecks(scope);
  const total = STEPS.reduce((n, s) => n + s.items.length, 0);
  const done = Object.values(checked).filter(Boolean).length;
  return (
    <div className="space-y-3">
      <div className="sticky top-[101px] z-[5] -mx-4 flex items-center gap-3 border-b border-border bg-background/95 px-4 py-2 backdrop-blur">
        <div className="h-2 flex-1 overflow-hidden rounded-full bg-navy-100" role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={done} aria-label="Avancement du process">
          <div className="h-full rounded-full bg-gold-500 transition-[width] duration-300" style={{ width: `${(done / total) * 100}%` }} />
        </div>
        <span className="text-xs tabular-nums text-muted-foreground">{done}/{total}</span>
        {done > 0 && <button type="button" onClick={reset} className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"><RotateCcw className="h-3 w-3" /> Effacer</button>}
      </div>
      <ol className="space-y-3">
        {STEPS.map((s, idx) => {
          const stepDone = s.items.every((_, k) => checked[`${s.id}.${k}`]);
          return (
            <li key={s.id} id={s.id} className={`scroll-mt-40 rounded-xl border bg-card p-4 ${stepDone ? "border-emerald-300" : "border-black/5"}`}>
              <div className="flex items-start gap-3">
                <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-semibold ${stepDone ? "bg-emerald-600 text-white" : "bg-navy-900 text-white"}`}>
                  {stepDone ? <Check className="h-4 w-4" /> : idx + 1}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-medium text-gold-700">{s.when}</p>
                  <h3 className="font-display text-base font-semibold leading-snug">{s.title}</h3>
                  <p className="mt-0.5 text-xs text-muted-foreground">{s.why}</p>
                </div>
              </div>
              {s.id === "vert" && <MixDiagram />}
              {s.id === "bleu" && <PureDiagram />}
              <ul className="mt-3 space-y-1">
                {s.items.map((it, k) => {
                  const key = `${s.id}.${k}`;
                  return (
                    <li key={key}>
                      <label className="flex cursor-pointer items-start gap-3 rounded-lg px-1 py-1.5 active:bg-black/[0.03]">
                        <input type="checkbox" checked={!!checked[key]} onChange={() => toggle(key)} className="peer sr-only" />
                        <span aria-hidden="true" className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border-2 transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-ring peer-focus-visible:ring-offset-1 ${checked[key] ? "border-gold-500 bg-gold-500 text-white" : "border-navy-300 bg-white"}`}>{checked[key] && <Check className="h-3.5 w-3.5" strokeWidth={3} />}</span>
                        <span className={`text-sm leading-snug ${checked[key] ? "text-muted-foreground line-through" : ""}`}>{it}</span>
                      </label>
                    </li>
                  );
                })}
              </ul>
              {s.id === "depart" && <SmsTemplate />}
            </li>
          );
        })}
      </ol>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Schémas de dilution                                                 */
/* ------------------------------------------------------------------ */

function Jerrican({ color, label, sub }: { color: string; label: string; sub: string }) {
  return (
    <figure className="flex flex-col items-center gap-1 text-center">
      <svg viewBox="0 0 60 72" className="h-16 w-14" aria-hidden="true">
        <rect x="20" y="2" width="14" height="9" rx="2" fill="#344B69" />
        <path d="M8 16 Q8 11 13 11 H47 Q52 11 52 16 V64 Q52 70 46 70 H14 Q8 70 8 64 Z" fill={color} />
        <rect x="14" y="30" width="32" height="22" rx="3" fill="white" opacity="0.9" />
        <path d="M38 14 h8 v7 h-8 z" fill="white" opacity="0.35" />
      </svg>
      <figcaption className="text-xs font-semibold">{label}</figcaption>
      <span className="text-[11px] text-muted-foreground">{sub}</span>
    </figure>
  );
}

function MixDiagram() {
  return (
    <div className="mt-3 rounded-lg bg-emerald-50 p-3">
      <div className="flex items-center justify-around gap-2">
        <Jerrican color="#16A34A" label="1 L" sub="Dalep vert (2100)" />
        <span className="text-xl font-semibold text-emerald-800" aria-hidden="true">+</span>
        <Jerrican color="#7DD3FC" label="7 L" sub="Eau claire" />
        <span className="text-xl font-semibold text-emerald-800" aria-hidden="true">=</span>
        <Jerrican color="#4ADE80" label="8 L" sub="Mélange = 16 m²" />
      </div>
      <div className="mt-3 flex h-5 overflow-hidden rounded" aria-label="Proportion : 1 part de produit pour 7 parts d’eau">
        <div className="flex w-[12.5%] items-center justify-center bg-emerald-600 text-[10px] font-semibold text-white">1</div>
        {Array.from({ length: 7 }, (_, k) => <div key={k} className="flex flex-1 items-center justify-center border-l border-white/70 bg-sky-300 text-[10px] text-sky-900">eau</div>)}
      </div>
      <p className="mt-2 text-xs text-emerald-900">Dans le seau : d’abord l’eau, puis le produit, puis je mélange.</p>
    </div>
  );
}

function PureDiagram() {
  return (
    <div className="mt-3 rounded-lg bg-sky-50 p-3">
      <div className="flex items-center justify-around gap-2">
        <Jerrican color="#2563EB" label="Pur" sub="Dalep bleu (D21)" />
        <span className="text-xl font-semibold text-sky-900" aria-hidden="true">+</span>
        <figure className="flex flex-col items-center gap-1 text-center">
          <svg viewBox="0 0 60 72" className="h-16 w-14" aria-hidden="true">
            <path d="M8 16 Q8 11 13 11 H47 Q52 11 52 16 V64 Q52 70 46 70 H14 Q8 70 8 64 Z" fill="none" stroke="#94A3B8" strokeWidth="3" strokeDasharray="5 4" />
            <path d="M16 22 L44 60 M44 22 L16 60" stroke="#DC2626" strokeWidth="4" strokeLinecap="round" />
          </svg>
          <figcaption className="text-xs font-semibold">0 L</figcaption>
          <span className="text-[11px] text-muted-foreground">Pas d’eau</span>
        </figure>
        <span className="text-xl font-semibold text-sky-900" aria-hidden="true">=</span>
        <Jerrican color="#2563EB" label="1 L" sub="= 5 m²" />
      </div>
      <p className="mt-2 text-xs text-sky-900">Prêt à l’emploi : je verse directement dans la cuve propre.</p>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Calcul des quantités                                                */
/* ------------------------------------------------------------------ */

export function DosageCalculator({ initialM2 }: { initialM2?: number }) {
  const [m2, setM2] = React.useState(initialM2 ? String(initialM2) : "");
  const [tank, setTank] = React.useState("");
  const plan = planForSurface(Number(m2.replace(",", ".")));
  const t = planForTank(Number(tank.replace(",", ".")));
  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-black/5 bg-card p-4">
        <label htmlFor="calc-m2" className="text-sm font-semibold">Surface du toit</label>
        <div className="mt-2 flex items-center gap-2">
          <input id="calc-m2" inputMode="decimal" value={m2} onChange={(e) => setM2(e.target.value)} placeholder="ex. 120" className="h-12 w-full rounded-lg border border-input bg-background px-3 text-lg tabular-nums focus:outline-none focus:ring-2 focus:ring-ring" />
          <span className="text-sm text-muted-foreground">m²</span>
        </div>
        {plan ? (
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <div className="rounded-lg border-l-4 border-emerald-600 bg-emerald-50 p-3">
              <p className="text-xs font-semibold text-emerald-800">{DALEP_VERT.nickname} · à diluer</p>
              <p className="mt-1 text-2xl font-semibold tabular-nums text-emerald-950">{litres(plan.vert.concentrateL)}</p>
              <p className="text-sm text-emerald-900">+ {litres(plan.vert.waterL)} d’eau = {litres(plan.vert.mixL)} de mélange</p>
              <p className="mt-1 text-xs text-emerald-800">À emporter : {plan.vert.cans5L} bidon{plan.vert.cans5L > 1 ? "s" : ""} de 5 L · {litres(plan.vert.waterL)} d’eau</p>
            </div>
            <div className="rounded-lg border-l-4 border-blue-600 bg-sky-50 p-3">
              <p className="text-xs font-semibold text-blue-800">{DALEP_BLEU.nickname} · pur</p>
              <p className="mt-1 text-2xl font-semibold tabular-nums text-blue-950">{litres(plan.bleu.litres)}</p>
              <p className="text-sm text-blue-900">sans eau</p>
              <p className="mt-1 text-xs text-blue-800">À emporter : {plan.bleu.cans5L} bidon{plan.bleu.cans5L > 1 ? "s" : ""} de 5 L</p>
            </div>
          </div>
        ) : (
          <p className="mt-3 text-xs text-muted-foreground">Tape la surface notée sur la fiche chantier.</p>
        )}
      </div>

      <div className="rounded-xl border border-black/5 bg-card p-4">
        <label htmlFor="calc-tank" className="text-sm font-semibold">Je remplis une cuve de…</label>
        <div className="mt-2 flex items-center gap-2">
          <input id="calc-tank" inputMode="decimal" value={tank} onChange={(e) => setTank(e.target.value)} placeholder="ex. 16" className="h-12 w-full rounded-lg border border-input bg-background px-3 text-lg tabular-nums focus:outline-none focus:ring-2 focus:ring-ring" />
          <span className="text-sm text-muted-foreground">litres</span>
        </div>
        {t ? (
          <p className="mt-3 text-sm">
            Je mets <strong className="text-emerald-800">{litres(t.concentrateL)} de Dalep vert</strong> et <strong className="text-sky-800">{litres(t.waterL)} d’eau</strong>. Cette cuve traite environ <strong>{t.coversM2} m²</strong>.
          </p>
        ) : (
          <p className="mt-3 text-xs text-muted-foreground">Pour le Dalep bleu, pas de calcul : la cuve se remplit avec le produit pur.</p>
        )}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* SMS « je suis en route »                                            */
/* ------------------------------------------------------------------ */

function SmsTemplate() {
  const [copied, setCopied] = React.useState(false);
  const text = departureSms();
  return (
    <div className="mt-3 rounded-lg bg-navy-50 p-3">
      <p className="text-xs font-semibold text-navy-700">SMS à envoyer</p>
      <p className="mt-1 text-sm">{text}</p>
      <button type="button" onClick={() => { navigator.clipboard?.writeText(text).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1800); }).catch(() => {}); }} className="mt-2 inline-flex items-center gap-1.5 text-xs font-medium text-sky-700">
        {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />} {copied ? "Copié" : "Copier le texte"}
      </button>
    </div>
  );
}
