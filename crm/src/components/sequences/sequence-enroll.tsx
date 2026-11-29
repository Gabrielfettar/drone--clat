"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2, Users, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

const STATUS_OPTIONS = [
  { value: "NEW", label: "Nouveau" },
  { value: "CONTACTED", label: "Contacté" },
  { value: "REPLIED", label: "A répondu" },
  { value: "INTERESTED", label: "Intéressé" },
  { value: "LOST", label: "Perdu" },
  { value: "INACTIVE", label: "Inactif" },
];

type Candidate = {
  id: string; firstName: string | null; lastName: string | null; companyName: string | null;
  email: string | null; linkedinUrl: string | null; specialty: string | null; status: string; city: string | null;
};

type Filter = {
  q: string; status: string[]; sector: string; region: string; city: string; department: string; tag: string; hasEmail: boolean; hasLinkedIn: boolean;
};

const INITIAL: Filter = { q: "", status: ["NEW", "CONTACTED"], sector: "", region: "", city: "", department: "", tag: "", hasEmail: true, hasLinkedIn: false };

export function SequenceEnroll({ sequenceId, highlight }: { sequenceId: string; highlight?: boolean }) {
  const router = useRouter();
  const [filter, setFilter] = React.useState<Filter>(INITIAL);
  const [candidates, setCandidates] = React.useState<Candidate[]>([]);
  const [total, setTotal] = React.useState(0);
  const [selected, setSelected] = React.useState<Set<string>>(new Set());
  const [loading, setLoading] = React.useState(true);
  const [enrolling, setEnrolling] = React.useState(false);
  const [facets, setFacets] = React.useState<{ specialties: string[]; regions: string[]; cities: string[] }>({ specialties: [], regions: [], cities: [] });
  const set = <K extends keyof Filter>(k: K, v: Filter[K]) => setFilter((f) => ({ ...f, [k]: v }));

  React.useEffect(() => {
    fetch("/api/leads/facets").then((r) => r.json()).then(setFacets).catch(() => undefined);
  }, []);

  const load = React.useCallback(async (f: Filter) => {
    setLoading(true);
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries(f)) {
      if (Array.isArray(v)) v.forEach((x) => p.append(k, x));
      else if (typeof v === "boolean") { if (v) p.set(k, "true"); }
      else if (v) p.set(k, v);
    }
    const json = await fetch(`/api/sequences/${sequenceId}/candidates?${p}`).then((r) => r.json()).catch(() => ({ leads: [], total: 0 }));
    setCandidates(json.leads ?? []);
    setTotal(json.total ?? 0);
    setLoading(false);
  }, [sequenceId]);

  React.useEffect(() => {
    const t = setTimeout(() => load(filter), 300);
    return () => clearTimeout(t);
  }, [filter, load]);

  const toggle = (id: string) => setSelected((prev) => {
    const next = new Set(prev);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });
  const allVisibleSelected = candidates.length > 0 && candidates.every((c) => selected.has(c.id));

  const enroll = async (payload: object, count: number) => {
    if (count > 50 && !confirm(`Inscrire ${count} prospects dans cette campagne ?`)) return;
    setEnrolling(true);
    const res = await fetch(`/api/sequences/${sequenceId}/enroll`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
    const json = await res.json().catch(() => ({}));
    setEnrolling(false);
    if (!res.ok) return toast.error("Inscription impossible");
    toast.success(`${json.enrolled} prospect(s) ajouté(s) à la campagne`);
    setSelected(new Set());
    await load(filter);
    router.refresh();
  };

  const { q, status, sector, region, city, department, tag, hasEmail, hasLinkedIn } = filter;
  const bulkFilter = { q: q || undefined, status, sector: sector || undefined, region: region || undefined, city: city || undefined, department: department || undefined, tag: tag || undefined, hasEmail, hasLinkedIn };

  return (
    <Card className={cn(highlight && "ring-1 ring-gold-500/40")}>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-sm"><Users className="h-4 w-4" /> Ajouter des prospects</CardTitle>
        <CardDescription>Filtre ta base, coche les prospects ou inscris tous les résultats. Les prospects déjà inscrits ou désinscrits (STOP) sont exclus.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="grid gap-2 sm:grid-cols-3">
          <Input placeholder="Nom, entreprise, email…" value={q} onChange={(e) => set("q", e.target.value)} />
          <Input placeholder="Secteur / spécialité" list="enroll-sectors" value={sector} onChange={(e) => set("sector", e.target.value)} />
          <Input placeholder="Région" list="enroll-regions" value={region} onChange={(e) => set("region", e.target.value)} />
          <Input placeholder="Ville" list="enroll-cities" value={city} onChange={(e) => set("city", e.target.value)} />
          <Input placeholder="Département (ex : 75)" inputMode="numeric" maxLength={3} value={department} onChange={(e) => set("department", e.target.value.replace(/\D/g, ""))} />
          <Input placeholder="Tag" value={tag} onChange={(e) => set("tag", e.target.value)} />
          <datalist id="enroll-sectors">{facets.specialties.map((s) => <option key={s} value={s} />)}</datalist>
          <datalist id="enroll-regions">{facets.regions.map((s) => <option key={s} value={s} />)}</datalist>
          <datalist id="enroll-cities">{facets.cities.slice(0, 500).map((s) => <option key={s} value={s} />)}</datalist>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="text-muted-foreground">Statut :</span>
          {STATUS_OPTIONS.map((s) => (
            <button key={s.value} type="button" onClick={() => set("status", status.includes(s.value) ? status.filter((x) => x !== s.value) : [...status, s.value])}
              className={cn("rounded-full px-2.5 py-1", status.includes(s.value) ? "bg-gold-500/15 text-gold-600 ring-1 ring-gold-500/30" : "bg-black/[0.04] text-muted-foreground")}>
              {s.label}
            </button>
          ))}
          <span className="mx-1 h-4 w-px bg-black/10" />
          <label className="flex items-center gap-1.5"><Checkbox checked={hasEmail} onCheckedChange={(v) => set("hasEmail", Boolean(v))} /> Avec email</label>
          <label className="flex items-center gap-1.5"><Checkbox checked={hasLinkedIn} onCheckedChange={(v) => set("hasLinkedIn", Boolean(v))} /> Avec LinkedIn</label>
          <button type="button" className="ml-auto text-muted-foreground hover:text-foreground" onClick={() => setFilter(INITIAL)}>Réinitialiser</button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <label className="flex items-center gap-2 text-muted-foreground">
            <Checkbox checked={allVisibleSelected} onCheckedChange={(v) => setSelected((prev) => {
              const next = new Set(prev);
              candidates.forEach((c) => (v ? next.add(c.id) : next.delete(c.id)));
              return next;
            })} />
            {loading ? "Recherche…" : `${total} prospect(s) correspondant(s)${total > candidates.length ? ` — ${candidates.length} affichés` : ""}`}
          </label>
          <span className="text-muted-foreground">{selected.size} sélectionné(s)</span>
        </div>

        <div className="max-h-[360px] divide-y divide-black/5 overflow-y-auto rounded-md border border-black/5">
          {loading && <p className="flex items-center gap-2 p-4 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Chargement…</p>}
          {!loading && candidates.map((c) => (
            <label key={c.id} className="flex cursor-pointer items-center gap-3 px-3 py-2 text-sm hover:bg-black/[0.02]">
              <Checkbox checked={selected.has(c.id)} onCheckedChange={() => toggle(c.id)} />
              <span className="min-w-0 flex-1">
                <span className="block truncate">{c.firstName} {c.lastName}{c.companyName ? <span className="text-muted-foreground"> · {c.companyName}</span> : null}</span>
                <span className="block truncate text-[11px] text-muted-foreground">{[c.email, c.specialty, c.city].filter(Boolean).join(" · ") || "—"}</span>
              </span>
              <div className="flex items-center gap-1">
                {c.email ? <Badge variant="outline" className="text-[10px]">email</Badge> : null}
                {c.linkedinUrl ? <Badge variant="outline" className="text-[10px]">in</Badge> : null}
              </div>
            </label>
          ))}
          {!loading && candidates.length === 0 && <p className="p-4 text-sm text-muted-foreground">Aucun prospect ne correspond à ces filtres.</p>}
        </div>

        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="outline" disabled={enrolling || !total} onClick={() => enroll({ filter: bulkFilter }, total)}>
            Inscrire les {Math.min(total, 2000)} résultats
          </Button>
          <Button disabled={!selected.size || enrolling} onClick={() => enroll({ leadIds: [...selected] }, selected.size)}>
            {enrolling ? <Loader2 className="h-4 w-4 animate-spin" /> : <UserPlus className="h-4 w-4" />} Inscrire la sélection ({selected.size})
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
