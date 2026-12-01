"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, Box, Calculator, Check, CircleDashed, Image as ImageIcon, Loader2, Lock, RefreshCw, Ruler, Settings2 } from "lucide-react";
import { Roof3D } from "@/components/leads/roof-3d";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";
import type { RoofView } from "@/lib/roof-estimate";
import type { LngLat } from "@/lib/roof-geometry";

const eur = (n: number) => n.toLocaleString("fr-FR", { style: "currency", currency: "EUR", maximumFractionDigits: 0 });
const PITCH_LABEL: Record<string, string> = { ign: "mesurée IGN", flat: "toit plat (IGN)", default: "par défaut", manual: "saisie à la main" };

/* ---------------------------------------------------------- Vue aérienne */

function AerialView({ view, onToggle, busy }: { view: RoofView; onToggle: (id: string) => void; busy: boolean }) {
  const { data } = view;
  const point = data.point!;
  const shown = data.buildings.filter((b) => b.distanceM <= 30 || data.included.includes(b.id));
  const pts = [...shown.flatMap((b) => b.ring), [point.lng, point.lat] as LngLat];
  const lngs = pts.map((p) => p[0]), lats = pts.map((p) => p[1]);
  const kx = 111_320 * Math.cos((point.lat * Math.PI) / 180), ky = 110_540;
  // Cadre d'au moins 50 m, marge de 8 m, proportions réelles.
  let minLng = Math.min(...lngs) - 8 / kx, maxLng = Math.max(...lngs) + 8 / kx;
  let minLat = Math.min(...lats) - 8 / ky, maxLat = Math.max(...lats) + 8 / ky;
  const widen = (min: number, max: number, k: number) => { const m = (max - min) * k; return m < 50 ? [min - (50 - m) / 2 / k, max + (50 - m) / 2 / k] : [min, max]; };
  [minLng, maxLng] = widen(minLng, maxLng, kx);
  [minLat, maxLat] = widen(minLat, maxLat, ky);
  const W = 640, H = Math.min(520, Math.max(280, Math.round((W * (maxLat - minLat) * ky) / ((maxLng - minLng) * kx))));
  // Ajuste la largeur couverte pour garder des pixels carrés avec la hauteur retenue.
  const spanLng = ((maxLat - minLat) * ky * W) / H / kx, midLng = (minLng + maxLng) / 2;
  minLng = midLng - spanLng / 2; maxLng = midLng + spanLng / 2;
  const x = (lng: number) => ((lng - minLng) / (maxLng - minLng)) * W;
  const y = (lat: number) => ((maxLat - lat) / (maxLat - minLat)) * H;
  const wms = new URL("https://data.geopf.fr/wms-r/wms");
  wms.search = new URLSearchParams({ SERVICE: "WMS", VERSION: "1.3.0", REQUEST: "GetMap", LAYERS: "ORTHOIMAGERY.ORTHOPHOTOS", STYLES: "", CRS: "EPSG:4326", BBOX: `${minLat},${minLng},${maxLat},${maxLng}`, WIDTH: String(W * 2), HEIGHT: String(H * 2), FORMAT: "image/jpeg" }).toString();

  return (
    <figure className="overflow-hidden rounded-lg border bg-navy-950">
      <div className="relative" style={{ aspectRatio: `${W} / ${H}` }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={wms.toString()} alt="Vue aérienne IGN du bâtiment" className="absolute inset-0 h-full w-full object-cover text-[0px]" />
        <svg viewBox={`0 0 ${W} ${H}`} className="absolute inset-0 h-full w-full">
          {shown.map((b) => {
            const on = data.included.includes(b.id);
            return (
              <polygon key={b.id} points={b.ring.map(([lng, lat]) => `${x(lng).toFixed(1)},${y(lat).toFixed(1)}`).join(" ")}
                onClick={() => !busy && onToggle(b.id)} role="button" aria-pressed={on} aria-label={`${on ? "Retirer" : "Ajouter"} le bâtiment de ${Math.round(b.footprintM2)} m²`}
                className="cursor-pointer transition-opacity hover:opacity-90"
                fill={on ? "rgba(0,145,235,0.35)" : "rgba(255,255,255,0.06)"} stroke={on ? "#38BDF8" : "rgba(255,255,255,0.85)"} strokeWidth={on ? 2.5 : 1.5} strokeDasharray={on ? undefined : "5 4"} />
            );
          })}
          <circle cx={x(point.lng)} cy={y(point.lat)} r={6} fill="#F59E0B" stroke="white" strokeWidth={2} />
        </svg>
      </div>
      <figcaption className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-[11px] text-navy-200">
        <span><span className="mr-1 inline-block h-2 w-2 rounded-full bg-amber-500 align-middle" /> adresse · bleu : compté · pointillés : cliquer pour ajouter (garage, annexe…)</span>
        <span>Photo aérienne © IGN</span>
      </figcaption>
    </figure>
  );
}

/* --------------------------------------------------------------- Panneau */

export function RoofEstimatePanel({ leadId, initial, hasAddress, canEditSettings }: { leadId: string; initial: RoofView | null; hasAddress: boolean; canEditSettings: boolean }) {
  const router = useRouter();
  const [view, setView] = React.useState(initial);
  const [busy, setBusy] = React.useState<string | null>(null);
  const [pitch, setPitch] = React.useState(initial?.data.pitchOverride?.toString() ?? "");
  const [surface, setSurface] = React.useState(initial?.data.surfaceOverride?.toString() ?? "");
  const [mode, setMode] = React.useState<"3d" | "photo">("3d");

  async function call(method: "POST" | "PATCH", body: object | undefined, what: string) {
    setBusy(what);
    try {
      const res = await fetch(`/api/leads/${leadId}/roof`, { method, headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
      const json = await res.json().catch(() => null);
      if (!res.ok) throw new Error(json?.error ?? "Erreur");
      setView(json);
      return json as RoofView;
    } catch (e) {
      toast.error((e as Error).message);
      return null;
    } finally {
      setBusy(null);
    }
  }

  const header = (
    <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 space-y-0">
      <div>
        <CardTitle className="flex items-center gap-2 text-sm"><Ruler className="h-4 w-4 text-gold-500" /> Toiture et coût de revient</CardTitle>
        <p className="mt-1 inline-flex items-center gap-1 text-[11px] text-muted-foreground"><Lock className="h-3 w-3" /> Usage interne : le client ne reçoit aucun prix.</p>
      </div>
      {hasAddress && (
        <Button size="sm" variant="outline" disabled={!!busy} onClick={() => call("POST", undefined, "calc").then((v) => v && toast.success("Estimation à jour"))}>
          {busy === "calc" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />} {view ? "Recalculer" : "Calculer"}
        </Button>
      )}
    </CardHeader>
  );

  if (!view) {
    return (
      <Card>{header}
        <CardContent className="text-sm text-muted-foreground">
          {hasAddress ? "Pas encore calculé. Le CRM le fait tout seul dans les 10 minutes après l'arrivée de la demande, ou cliquez sur « Calculer »." : "Ajoutez l'adresse du bien (rue et numéro) dans « Bien à traiter » : le CRM trouvera le toit automatiquement."}
        </CardContent>
      </Card>
    );
  }

  const { data, summary, grid } = view;
  const cost = summary.cost;
  const google = data.google && "roofM2" in data.google ? data.google : null;
  const gap = google && summary.computedM2 ? Math.round(((google.roofM2 - summary.computedM2) / summary.computedM2) * 100) : null;
  const toggle = (id: string) => {
    const included = data.included.includes(id) ? data.included.filter((i) => i !== id) : [...data.included, id];
    void call("PATCH", { included }, "toggle");
  };

  const steps: { label: string; value: string; state: "ok" | "warn" | "todo" }[] = [
    { label: "Adresse", value: data.point ? "localisée" : "introuvable", state: data.point ? "ok" : "warn" },
    { label: "Toit", value: summary.parts.length ? `${summary.parts.length} bâtiment${summary.parts.length > 1 ? "s" : ""} (IGN)` : data.surfaceOverride ? "saisi à la main" : "non trouvé", state: summary.parts.length || data.surfaceOverride ? "ok" : "warn" },
    { label: "Surface", value: summary.roofM2 ? `${summary.roofM2} m²` : "—", state: summary.roofM2 ? "ok" : "todo" },
    { label: "Coût de revient", value: !cost ? "—" : cost.complete ? eur(cost.total) : `${cost.missing.length} info${cost.missing.length > 1 ? "s" : ""} à renseigner`, state: !cost ? "todo" : cost.complete ? "ok" : "warn" },
  ];

  return (
    <Card>{header}
      <CardContent className="space-y-5">
        <ol className="grid gap-2 sm:grid-cols-4" aria-label="Étapes du calcul">
          {steps.map((st, i) => (
            <li key={st.label} className={`flex items-center gap-2.5 rounded-lg border px-3 py-2 ${st.state === "ok" ? "border-emerald-200 bg-emerald-50/60" : st.state === "warn" ? "border-amber-200 bg-amber-50/60" : "bg-muted/30"}`}>
              <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold ${st.state === "ok" ? "bg-emerald-600 text-white" : st.state === "warn" ? "bg-amber-500 text-white" : "bg-muted text-muted-foreground"}`}>
                {st.state === "ok" ? <Check className="h-3.5 w-3.5" /> : st.state === "warn" ? "!" : <CircleDashed className="h-3.5 w-3.5" />}
              </span>
              <span className="min-w-0"><span className="block text-[11px] text-muted-foreground">{i + 1}. {st.label}</span><span className="block truncate text-sm font-medium">{st.value}</span></span>
            </li>
          ))}
        </ol>

        {data.messages.length > 0 && (
          <ul className="space-y-1 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
            {data.messages.map((m) => <li key={m} className="flex gap-2"><AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />{m}</li>)}
          </ul>
        )}

        <div className="grid gap-5 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
          {data.point && data.buildings.length > 0 ? (
            <div className="space-y-2">
              <div className="inline-flex rounded-lg border bg-muted/40 p-0.5 text-xs" role="tablist" aria-label="Affichage du toit">
                {([["3d", "Maquette 3D", Box], ["photo", "Vue aérienne", ImageIcon]] as const).map(([k, l, Icon]) => (
                  <button key={k} type="button" role="tab" aria-selected={mode === k} onClick={() => setMode(k)}
                    className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 font-medium ${mode === k ? "bg-white shadow-sm" : "text-muted-foreground hover:text-foreground"}`}>
                    <Icon className="h-3.5 w-3.5" /> {l}
                  </button>
                ))}
              </div>
              {mode === "3d" && summary.parts.length > 0
                ? <Roof3D parts={summary.parts.map((p) => ({ id: p.id, ring: p.ring, pitch: p.pitch, roofM2: p.roofM2, heightM: p.heightM }))} origin={data.point} />
                : <AerialView view={view} onToggle={toggle} busy={!!busy} />}
              {mode === "3d" && <p className="text-[11px] text-muted-foreground">Pour ajouter un garage ou une annexe : onglet « Vue aérienne », cliquez sur le bâtiment.</p>}
            </div>
          ) : <div className="flex min-h-40 items-center justify-center rounded-lg border border-dashed text-xs text-muted-foreground">Pas de vue aérienne : bâtiment non trouvé.</div>}

          <div className="space-y-4">
            <div>
              <p className="text-xs text-muted-foreground">Surface de toiture retenue</p>
              <p className="font-display text-3xl font-semibold tabular-nums">{summary.roofM2 ? `${summary.roofM2} m²` : "—"}</p>
              {data.surfaceOverride != null ? (
                <p className="text-xs text-muted-foreground">Saisie à la main (calcul : {summary.computedM2} m²)</p>
              ) : summary.parts.length > 0 && (
                <p className="text-xs text-muted-foreground">
                  {summary.parts.map((p) => `${Math.round(p.footprintM2)} m² au sol, pente ${p.pitch}° (${PITCH_LABEL[p.pitchSource]})`).join(" + ")}
                </p>
              )}
              {google && <p className="mt-1 text-xs">Google : {google.roofM2} m²{gap != null && <span className={Math.abs(gap) > 15 ? " font-medium text-amber-700" : " text-emerald-700"}> ({gap > 0 ? "+" : ""}{gap} %{Math.abs(gap) > 15 ? ", à vérifier" : ", cohérent"})</span>}{google.imageryDate ? ` · image du ${google.imageryDate}` : ""}</p>}
              {data.google && "error" in data.google && <p className="mt-1 text-xs text-muted-foreground">{data.google.error}</p>}
              {data.route && <p className="mt-1 text-xs text-muted-foreground">Trajet depuis Compiègne : {data.route.km.toLocaleString("fr-FR")} km, {data.route.min} min{data.route.source === "estimation" ? " (estimé)" : ""}</p>}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <label className="space-y-1 text-xs">
                <span className="text-muted-foreground">Pente (°)</span>
                <Input inputMode="decimal" placeholder="auto" value={pitch} onChange={(e) => setPitch(e.target.value)}
                  onBlur={() => { const v = pitch.trim() === "" ? null : Number(pitch.replace(",", ".")); if (v === data.pitchOverride || (v != null && !(v >= 0 && v <= 60))) return; void call("PATCH", { pitchOverride: v }, "pitch"); }} />
              </label>
              <label className="space-y-1 text-xs">
                <span className="text-muted-foreground">Surface forcée (m²)</span>
                <Input inputMode="numeric" placeholder="auto" value={surface} onChange={(e) => setSurface(e.target.value)}
                  onBlur={() => { const v = surface.trim() === "" ? null : Math.round(Number(surface.replace(",", "."))); if (v === data.surfaceOverride || (v != null && !(v > 0))) return; void call("PATCH", { surfaceOverride: v }, "surface"); }} />
              </label>
            </div>

            {summary.roofM2 > 0 && view.leadSurfaceM2 !== summary.roofM2 && (
              <Button size="sm" variant="secondary" className="w-full" disabled={!!busy}
                onClick={() => call("PATCH", { applyToLead: true }, "apply").then((v) => { if (v) { toast.success(`Surface de la fiche : ${v.summary.roofM2} m²`); router.refresh(); } })}>
                {busy === "apply" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />} Reporter {summary.roofM2} m² sur la fiche{view.leadSurfaceM2 ? ` (au lieu de ${view.leadSurfaceM2} m²)` : ""}
              </Button>
            )}
          </div>
        </div>

        {cost && (
          <div className="rounded-lg border">
            <div className="flex items-center justify-between border-b px-3 py-2">
              <p className="flex items-center gap-2 text-sm font-medium"><Calculator className="h-4 w-4 text-gold-500" /> Coût de revient</p>
              {canEditSettings && <Link href="/settings/couts" className="inline-flex items-center gap-1 text-xs text-sky-700"><Settings2 className="h-3.5 w-3.5" /> Régler les tarifs</Link>}
            </div>
            <table className="w-full text-sm">
              <tbody>
                {cost.lines.map((l) => (
                  <tr key={l.key} className="border-b last:border-0">
                    <td className="px-3 py-2 align-top"><p className="font-medium">{l.label}</p><p className="text-xs text-muted-foreground">{l.detail}</p></td>
                    <td className="whitespace-nowrap px-3 py-2 text-right align-top tabular-nums">{l.amount != null ? eur(l.amount) : <span className="text-xs text-amber-700">À renseigner</span>}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t bg-muted/40">
                  <td className="px-3 py-2 font-semibold">Total coût de revient HT{!cost.complete && <span className="ml-2 text-xs font-normal text-amber-700">incomplet</span>}</td>
                  <td className="px-3 py-2 text-right font-semibold tabular-nums">{eur(cost.total)}</td>
                </tr>
                <tr>
                  <td className="px-3 py-2 text-muted-foreground">Prix conseillé HT{view.coefficient ? ` (coût × ${view.coefficient.toLocaleString("fr-FR")})` : ""}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{cost.suggestedPrice != null ? eur(cost.suggestedPrice) : <span className="text-xs text-amber-700">{view.coefficient ? "Coût incomplet" : "Coefficient à renseigner"}</span>}</td>
                </tr>
                <tr>
                  <td className="px-3 py-2 text-muted-foreground">Prix de la grille au m²</td>
                  <td className="px-3 py-2 text-right tabular-nums">{grid?.priced ? eur(grid.value) : <span className="text-xs text-amber-700">Prix au m² à renseigner</span>}</td>
                </tr>
                {grid?.priced && cost.complete && (
                  <tr>
                    <td className="px-3 py-2 text-muted-foreground">Marge avec la grille</td>
                    <td className={`px-3 py-2 text-right font-medium tabular-nums ${grid.value - cost.total < 0 ? "text-red-700" : "text-emerald-700"}`}>{eur(grid.value - cost.total)} ({Math.round(((grid.value - cost.total) / grid.value) * 100)} %)</td>
                  </tr>
                )}
              </tfoot>
            </table>
            {cost.missing.length > 0 && (
              <p className="border-t px-3 py-2 text-xs text-muted-foreground">Manque : {cost.missing.join(", ")}.</p>
            )}
          </div>
        )}
        <p className="text-[11px] text-muted-foreground">Estimation à partir des données publiques de l’IGN (BD TOPO) : vérifiez toujours sur la vue aérienne avant le devis. Calculé le {new Date(data.computedAt).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" })}.</p>
      </CardContent>
    </Card>
  );
}
