"use client";
import * as React from "react";
import { createPortal } from "react-dom";
import { useRouter, useSearchParams, usePathname } from "next/navigation";
import { Search, X, Building2, SlidersHorizontal } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { LEAD_STATUSES, LEAD_STATUS_META, FRENCH_REGIONS } from "@/lib/constants";
import { SECTOR_OPTIONS } from "@/lib/naf-sectors";

type CompanySuggestion = {
  id: string;
  name: string;
  sector: string | null;
  city: string | null;
  region: string | null;
  _count: { leads: number };
};

function highlightMatch(text: string | null, query: string): React.ReactNode {
  if (!text) return text;
  const lowerText = text.toLowerCase();
  const lowerQuery = query.toLowerCase();
  const index = lowerText.indexOf(lowerQuery);
  if (index === -1) return text;
  return (
    <>
      {text.slice(0, index)}
      <span style={{ backgroundColor: "rgba(226,177,58,0.4)", color: "#f4df8d", borderRadius: "2px", padding: "0 2px" }}>
        {text.slice(index, index + query.length)}
      </span>
      {text.slice(index + query.length)}
    </>
  );
}

export function CompanySearchFilters() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();

  const [q, setQ] = React.useState(params.get("q") ?? "");
  const [suggestions, setSuggestions] = React.useState<CompanySuggestion[]>([]);
  const [showSuggestions, setShowSuggestions] = React.useState(false);
  const [loading, setLoading] = React.useState(false);
  const [activeIndex, setActiveIndex] = React.useState(-1);
  const [mounted, setMounted] = React.useState(false);
  const [dropdownPos, setDropdownPos] = React.useState({ top: 0, left: 0, width: 0 });
  const [showExtra, setShowExtra] = React.useState(
    ["status", "region", "nafSector", "civility"].some((k) => !!params.get(k))
  );
  const formRef = React.useRef<HTMLFormElement>(null);
  const wrapperRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => { setMounted(true); }, []);

  // Sync q when URL changes externally
  React.useEffect(() => {
    setQ(params.get("q") ?? "");
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.get("q")]);

  // Update dropdown position
  const updatePos = React.useCallback(() => {
    if (formRef.current) {
      const rect = formRef.current.getBoundingClientRect();
      setDropdownPos({
        top: rect.bottom + window.scrollY + 4,
        left: rect.left + window.scrollX,
        width: rect.width,
      });
    }
  }, []);

  React.useEffect(() => {
    if (showSuggestions) {
      updatePos();
      window.addEventListener("scroll", updatePos, true);
      window.addEventListener("resize", updatePos);
      return () => {
        window.removeEventListener("scroll", updatePos, true);
        window.removeEventListener("resize", updatePos);
      };
    }
  }, [showSuggestions, suggestions.length, updatePos]);

  // Debounced live search
  React.useEffect(() => {
    const trimmed = q.trim();
    if (trimmed.length < 2) {
      setSuggestions([]);
      setShowSuggestions(false);
      return;
    }
    setLoading(true);
    const timer = setTimeout(() => {
      fetch(`/api/companies/search?q=${encodeURIComponent(trimmed)}`)
        .then((r) => r.json())
        .then((d) => {
          setSuggestions(d.companies || []);
          setShowSuggestions(true);
          setActiveIndex(-1);
        })
        .catch(() => setSuggestions([]))
        .finally(() => setLoading(false));
    }, 200);
    return () => clearTimeout(timer);
  }, [q]);

  // Click outside
  React.useEffect(() => {
    function onClickOutside(e: MouseEvent) {
      const t = e.target as Element;
      if (!wrapperRef.current?.contains(t) && !t?.closest?.("[data-company-suggestions]")) {
        setShowSuggestions(false);
      }
    }
    document.addEventListener("mousedown", onClickOutside);
    return () => document.removeEventListener("mousedown", onClickOutside);
  }, []);

  function searchNow(query?: string) {
    const searchQ = (query ?? q).trim();
    const next = new URLSearchParams(params.toString());
    next.delete("page");
    if (searchQ) next.set("q", searchQ);
    else next.delete("q");
    router.push(`${pathname}?${next.toString()}`);
    setShowSuggestions(false);
  }

  function update(key: string, value: string) {
    const next = new URLSearchParams(params.toString());
    next.delete("page");
    if (!value || value === "all") next.delete(key);
    else next.set(key, value);
    router.push(`${pathname}?${next.toString()}`);
  }

  function selectCompany(c: CompanySuggestion) {
    setShowSuggestions(false);
    router.push(`/companies/${c.id}`);
  }

  function handleKeyDown(e: React.KeyboardEvent) {
    if (!showSuggestions || suggestions.length === 0) return;
    if (e.key === "ArrowDown") { e.preventDefault(); setActiveIndex((i) => (i + 1) % suggestions.length); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setActiveIndex((i) => (i - 1 + suggestions.length) % suggestions.length); }
    else if (e.key === "Enter" && activeIndex >= 0) { e.preventDefault(); selectCompany(suggestions[activeIndex]); }
    else if (e.key === "Escape") setShowSuggestions(false);
  }

  const status = params.get("status") ?? "all";
  const region = params.get("region") ?? "all";
  const nafSector = params.get("nafSector") ?? "all";
  const civility = params.get("civility") ?? "all";
  const FILTER_KEYS = ["q", "status", "region", "sector", "nafSector", "civility"];
  const hasFilters = FILTER_KEYS.some((k) => !!params.get(k));

  function clearAll() {
    setQ("");
    router.push(pathname);
  }

  return (
    <div className="flex flex-col gap-3">
      {/* Row 1: search + status + toggle */}
      <div className="flex flex-wrap items-center gap-2">
        <div ref={wrapperRef} className="flex-1 min-w-[220px] md:max-w-md relative">
          <form
            ref={formRef}
            className="flex gap-2"
            onSubmit={(e) => { e.preventDefault(); searchNow(); }}
          >
            <div className="relative flex-1">
              <Building2 className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                onKeyDown={handleKeyDown}
                onFocus={() => { if (q.trim().length >= 2) setShowSuggestions(true); }}
                placeholder="Établissement, ville, contact, téléphone…"
                className="pl-9"
              />
              {loading && (
                <div className="absolute right-2 top-2.5">
                  <div className="h-4 w-4 animate-spin rounded-full border-2 border-gold-500 border-t-transparent" />
                </div>
              )}
            </div>
            <Button type="submit" size="sm" variant="secondary" onMouseDown={(e) => e.preventDefault()}>
              <Search className="h-4 w-4" />
            </Button>
          </form>

          {/* Portal dropdown */}
          {mounted && showSuggestions && q.trim().length >= 2 && createPortal(
            <div
              data-company-suggestions
              style={{
                position: "fixed",
                top: `${dropdownPos.top}px`,
                left: `${dropdownPos.left}px`,
                width: `${dropdownPos.width}px`,
                zIndex: 999999,
                backgroundColor: "#0c1a40",
                border: "1px solid rgba(255,255,255,0.2)",
                borderRadius: "8px",
                boxShadow: "0 20px 60px -10px rgba(0,0,0,0.9)",
                maxHeight: "360px",
                overflowY: "auto",
                color: "#ffffff",
                fontFamily: "inherit",
              }}
              onMouseDown={(e) => e.preventDefault()}
            >
              {loading && suggestions.length === 0 && (
                <div style={{ padding: "12px", fontSize: "13px", color: "#a8bce9", textAlign: "center" }}>Recherche…</div>
              )}
              {suggestions.length > 0 && (
                <>
                  <div style={{ padding: "8px 12px", fontSize: "11px", color: "#a8bce9", borderBottom: "1px solid rgba(255,255,255,0.1)" }}>
                    {suggestions.length} établissement{suggestions.length > 1 ? "s" : ""} pour "{q}"
                  </div>
                  {suggestions.map((c, idx) => {
                    const isActive = idx === activeIndex;
                    const sub = [c.sector, c.city, c.region].filter(Boolean).join(" · ");
                    return (
                      <div
                        key={c.id}
                        onClick={() => selectCompany(c)}
                        onMouseEnter={() => setActiveIndex(idx)}
                        style={{
                          padding: "10px 12px",
                          backgroundColor: isActive ? "#152a60" : "transparent",
                          borderBottom: "1px solid rgba(255,255,255,0.06)",
                          cursor: "pointer",
                          color: "#ffffff",
                        }}
                      >
                        <div style={{ fontSize: "14px", fontWeight: 600, color: "#ffffff", marginBottom: "3px", lineHeight: 1.3 }}>
                          {highlightMatch(c.name, q)}
                          <span style={{ fontSize: "11px", color: "#ecc752", marginLeft: "8px", fontWeight: 400 }}>
                            · {c._count.leads} contact{c._count.leads > 1 ? "s" : ""}
                          </span>
                        </div>
                        {sub && (
                          <div style={{ fontSize: "12px", color: "#a8bce9", lineHeight: 1.3 }}>
                            {highlightMatch(sub, q)}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </>
              )}
              {!loading && suggestions.length === 0 && (
                <div style={{ padding: "12px", fontSize: "13px", color: "#a8bce9", textAlign: "center" }}>
                  Aucun établissement pour "{q}"
                </div>
              )}
            </div>,
            document.body
          )}
        </div>

        {/* Status filter — quick access */}
        <Select value={status} onValueChange={(v) => update("status", v)}>
          <SelectTrigger className="w-[165px]">
            <SelectValue placeholder="Statut des contacts" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Tous statuts</SelectItem>
            {LEAD_STATUSES.map((s) => (
              <SelectItem key={s} value={s}>
                <span className="flex items-center gap-2">
                  <span className={`h-1.5 w-1.5 rounded-full inline-block ${LEAD_STATUS_META[s].dot}`} />
                  {LEAD_STATUS_META[s].label}
                </span>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Button
          type="button"
          variant={showExtra ? "secondary" : "outline"}
          size="sm"
          onClick={() => setShowExtra((v) => !v)}
        >
          <SlidersHorizontal className="h-3.5 w-3.5 mr-1" />
          Filtres
        </Button>

        {hasFilters && (
          <Button variant="ghost" size="sm" onClick={clearAll}>
            <X className="h-4 w-4 mr-1" /> Réinitialiser
          </Button>
        )}
      </div>

      {/* Row 2: advanced filters */}
      {showExtra && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-black/5 bg-black/[0.02] px-3 py-2">
          <Select value={nafSector} onValueChange={(v) => update("nafSector", v)}>
            <SelectTrigger className="w-[240px]">
              <SelectValue placeholder="Secteur d’activité" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Tous secteurs</SelectItem>
              {SECTOR_OPTIONS.map((s) => (
                <SelectItem key={s} value={s}>{s}</SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select value={region} onValueChange={(v) => update("region", v)}>
            <SelectTrigger className="w-[200px]">
              <SelectValue placeholder="Région" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Toutes régions</SelectItem>
              {FRENCH_REGIONS.map((r) => (
                <SelectItem key={r} value={r}>{r}</SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select value={civility} onValueChange={(v) => update("civility", v)}>
            <SelectTrigger className="w-[190px]">
              <SelectValue placeholder="Civilité du contact" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Toutes civilités</SelectItem>
              <SelectItem value="female">Madame</SelectItem>
              <SelectItem value="male">Monsieur</SelectItem>
              <SelectItem value="unknown">Non renseignée</SelectItem>
            </SelectContent>
          </Select>
        </div>
      )}
    </div>
  );
}
