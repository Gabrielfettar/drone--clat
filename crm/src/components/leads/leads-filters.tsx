"use client";
import * as React from "react";
import { createPortal } from "react-dom";
import { useRouter, useSearchParams, usePathname } from "next/navigation";
import { Search, X, Phone, Mail, Linkedin, SlidersHorizontal, User } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { LEAD_STATUSES, LEAD_STATUS_META } from "@/lib/constants";

type Facets = { specialties: string[]; regions: string[]; cities: string[] };

type Suggestion = {
  id: string;
  firstName: string | null;
  lastName: string | null;
  email: string | null;
  phone: string | null;
  hospital: string | null;
  specialty: string | null;
  city: string | null;
  status: string;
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
      <span style={{ backgroundColor: 'rgba(226,177,58,0.4)', color: '#f4df8d', borderRadius: '2px', padding: '0 2px' }}>{text.slice(index, index + query.length)}</span>
      {text.slice(index + query.length)}
    </>
  );
}

export function LeadsFilters() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();

  const [q, setQ] = React.useState(params.get("q") ?? "");
  const [facets, setFacets] = React.useState<Facets>({ specialties: [], regions: [], cities: [] });
  const [showExtra, setShowExtra] = React.useState(
    ["specialty", "city", "hasPhone", "hasEmail", "hasLinkedin", "scoreMin"].some((k) => params.get(k))
  );

  // Live suggestions state
  const [suggestions, setSuggestions] = React.useState<Suggestion[]>([]);
  const [showSuggestions, setShowSuggestions] = React.useState(false);
  const [loadingSuggestions, setLoadingSuggestions] = React.useState(false);
  const [activeIndex, setActiveIndex] = React.useState(-1);
  const [mounted, setMounted] = React.useState(false);
  const [dropdownPos, setDropdownPos] = React.useState({ top: 0, left: 0, width: 0 });
  const searchRef = React.useRef<HTMLDivElement>(null);
  const inputWrapperRef = React.useRef<HTMLFormElement>(null);

  React.useEffect(() => { setMounted(true); }, []);

  // Update dropdown position
  const updatePosition = React.useCallback(() => {
    if (inputWrapperRef.current) {
      const rect = inputWrapperRef.current.getBoundingClientRect();
      setDropdownPos({
        top: rect.bottom + window.scrollY + 4,
        left: rect.left + window.scrollX,
        width: rect.width,
      });
    }
  }, []);

  React.useEffect(() => {
    if (showSuggestions) {
      updatePosition();
      window.addEventListener("scroll", updatePosition, true);
      window.addEventListener("resize", updatePosition);
      return () => {
        window.removeEventListener("scroll", updatePosition, true);
        window.removeEventListener("resize", updatePosition);
      };
    }
  }, [showSuggestions, suggestions.length, updatePosition]);

  // Fetch facets
  React.useEffect(() => {
    fetch("/api/leads/facets")
      .then((r) => r.json())
      .then((d) => setFacets(d))
      .catch(() => {});
  }, []);

  // Sync q state when URL params change externally
  React.useEffect(() => {
    setQ(params.get("q") ?? "");
  }, [params.get("q")]);

  // Live search with debounce
  React.useEffect(() => {
    const trimmed = q.trim();
    if (trimmed.length < 2) {
      setSuggestions([]);
      setShowSuggestions(false);
      return;
    }

    setLoadingSuggestions(true);
    const timer = setTimeout(() => {
      fetch(`/api/leads/search?q=${encodeURIComponent(trimmed)}`)
        .then((r) => r.json())
        .then((d) => {
          setSuggestions(d.leads || []);
          setShowSuggestions(true);
          setActiveIndex(-1);
        })
        .catch(() => {
          setSuggestions([]);
        })
        .finally(() => setLoadingSuggestions(false));
    }, 100);

    return () => clearTimeout(timer);
  }, [q]);

  // Close suggestions on click outside
  React.useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      const target = e.target as Node;
      const insideSearch = searchRef.current?.contains(target);
      const insidePortal = (target as Element)?.closest?.('[data-leads-suggestions]');
      if (!insideSearch && !insidePortal) {
        setShowSuggestions(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  function searchNow(query?: string) {
    const searchQ = query ?? q.trim();
    const next = new URLSearchParams(params.toString());
    next.delete("page");
    // When doing an explicit search, clear filters that may hide results
    if (searchQ) {
      next.set("q", searchQ);
      next.delete("status");
      next.delete("specialty");
      next.delete("region");
      next.delete("city");
      next.delete("hasPhone");
      next.delete("hasEmail");
      next.delete("hasLinkedin");
      next.delete("scoreMin");
    } else {
      next.delete("q");
    }
    router.push(`${pathname}?${next.toString()}`);
    setShowSuggestions(false);
  }

  function selectSuggestion(s: Suggestion) {
    // Navigate directly to the lead detail page
    setShowSuggestions(false);
    router.push(`/leads/${s.id}`);
  }

  function handleKeyDown(e: React.KeyboardEvent) {
    if (!showSuggestions || suggestions.length === 0) return;

    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIndex((i) => (i + 1) % suggestions.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIndex((i) => (i - 1 + suggestions.length) % suggestions.length);
    } else if (e.key === "Enter" && activeIndex >= 0) {
      e.preventDefault();
      selectSuggestion(suggestions[activeIndex]);
    } else if (e.key === "Escape") {
      setShowSuggestions(false);
    }
  }

  const status      = params.get("status")      ?? "all";
  const specialty   = params.get("specialty")   ?? "all";
  const region      = params.get("region")      ?? "all";
  const city        = params.get("city")        ?? "all";
  const hasPhone    = params.get("hasPhone")    ?? "all";
  const hasEmail    = params.get("hasEmail")    ?? "all";
  const hasLinkedin = params.get("hasLinkedin") ?? "all";
  const scoreMin    = params.get("scoreMin")    ?? "";

  function update(key: string, value: string) {
    const next = new URLSearchParams(params.toString());
    next.delete("page");
    if (!value || value === "all" || value === "") next.delete(key);
    else next.set(key, value);
    router.push(`${pathname}?${next.toString()}`);
  }

  const FILTER_KEYS = ["q", "status", "specialty", "region", "city", "hasPhone", "hasEmail", "hasLinkedin", "scoreMin"];
  const hasFilters = FILTER_KEYS.some((k) => params.get(k));

  return (
    <div className="flex flex-col gap-3">
      {/* Row 1: search + status + region + toggle */}
      <div className="flex flex-wrap items-center gap-2">
        <div ref={searchRef} className="flex-1 min-w-[200px] md:max-w-sm relative">
          <form
            ref={inputWrapperRef}
            className="flex gap-2"
            onSubmit={(e) => { e.preventDefault(); searchNow(); }}
          >
            <div className="relative flex-1">
              <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                onKeyDown={handleKeyDown}
                onFocus={() => { if (q.trim().length >= 2) setShowSuggestions(true); }}
                placeholder="Nom, email, téléphone, société, spécialité… (2 caractères min)"
                className="pl-9"
              />
              {loadingSuggestions && (
                <div className="absolute right-2 top-2.5">
                  <div className="h-4 w-4 animate-spin rounded-full border-2 border-gold-500 border-t-transparent" />
                </div>
              )}
            </div>
            <Button 
              type="submit" 
              size="sm" 
              variant="secondary"
              onMouseDown={(e) => e.preventDefault()}
            >
              <Search className="h-4 w-4" />
            </Button>
          </form>

          {/* Dropdown rendered via Portal to escape parent CSS contexts */}
          {mounted && showSuggestions && q.trim().length >= 2 && createPortal(
            <div
              data-leads-suggestions
              style={{
                position: 'fixed',
                top: `${dropdownPos.top}px`,
                left: `${dropdownPos.left}px`,
                width: `${dropdownPos.width}px`,
                zIndex: 999999,
                backgroundColor: '#0c1a40',
                border: '1px solid rgba(255,255,255,0.2)',
                borderRadius: '8px',
                boxShadow: '0 20px 60px -10px rgba(0,0,0,0.9)',
                maxHeight: '360px',
                overflowY: 'auto',
                color: '#ffffff',
                fontFamily: 'inherit',
              }}
              onMouseDown={(e) => e.preventDefault()}
            >
              {loadingSuggestions && suggestions.length === 0 && (
                <div style={{ padding: '12px', fontSize: '13px', color: '#a8bce9', textAlign: 'center' }}>
                  Recherche…
                </div>
              )}
              {suggestions.length > 0 && (
                <>
                  <div style={{ padding: '8px 12px', fontSize: '11px', color: '#a8bce9', borderBottom: '1px solid rgba(255,255,255,0.1)' }}>
                    {suggestions.length} résultat{suggestions.length > 1 ? "s" : ""} pour "{q}"
                  </div>
                  {suggestions.map((s, idx) => {
                    const isActive = idx === activeIndex;
                    const fullName = `${s.firstName || ""} ${s.lastName || ""}`.trim() || "Sans nom";
                    const subParts = [s.specialty, s.hospital, s.city, s.email, s.phone].filter(Boolean).join(" · ");
                    return (
                      <div
                        key={s.id}
                        onClick={() => selectSuggestion(s)}
                        onMouseEnter={() => setActiveIndex(idx)}
                        style={{
                          padding: '10px 12px',
                          backgroundColor: isActive ? '#152a60' : 'transparent',
                          borderBottom: '1px solid rgba(255,255,255,0.06)',
                          cursor: 'pointer',
                          color: '#ffffff',
                        }}
                      >
                        <div style={{ fontSize: '14px', fontWeight: 600, color: '#ffffff', marginBottom: '3px', lineHeight: 1.3 }}>
                          {highlightMatch(fullName, q)}
                          <span style={{ fontSize: '11px', color: '#ecc752', marginLeft: '8px', fontWeight: 400 }}>· {s.status}</span>
                        </div>
                        {subParts && (
                          <div style={{ fontSize: '12px', color: '#a8bce9', lineHeight: 1.3 }}>
                            {highlightMatch(subParts, q)}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </>
              )}
              {!loadingSuggestions && suggestions.length === 0 && (
                <div style={{ padding: '12px', fontSize: '13px', color: '#a8bce9', textAlign: 'center' }}>
                  Aucun résultat pour "{q}"
                </div>
              )}
            </div>,
            document.body
          )}
        </div>

        <Select value={status} onValueChange={(v) => update("status", v)}>
          <SelectTrigger className="w-[140px]"><SelectValue placeholder="Statut" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Tous statuts</SelectItem>
            {LEAD_STATUSES.map((s) => (
              <SelectItem key={s} value={s}>{LEAD_STATUS_META[s].label}</SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select value={region} onValueChange={(v) => update("region", v)}>
          <SelectTrigger className="w-[150px]"><SelectValue placeholder="Région" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Toutes régions</SelectItem>
            {facets.regions.map((r) => (
              <SelectItem key={r} value={r!}>{r}</SelectItem>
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
          Filtres avancés
        </Button>

        {hasFilters && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => { setQ(""); router.push(pathname); }}
          >
            <X className="h-4 w-4" /> Réinitialiser
          </Button>
        )}
      </div>

      {/* Row 2: advanced filters (togglable) */}
      {showExtra && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-black/5 bg-black/[0.02] px-3 py-2">
          {/* Specialty from DB */}
          <Select value={specialty} onValueChange={(v) => update("specialty", v)}>
            <SelectTrigger className="w-[200px]"><SelectValue placeholder="Spécialité / Département" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Toutes spécialités</SelectItem>
              {facets.specialties.map((s) => (
                <SelectItem key={s} value={s!}>{s}</SelectItem>
              ))}
            </SelectContent>
          </Select>

          {/* City from DB */}
          <Select value={city} onValueChange={(v) => update("city", v)}>
            <SelectTrigger className="w-[150px]"><SelectValue placeholder="Ville" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Toutes villes</SelectItem>
              {facets.cities.map((c) => (
                <SelectItem key={c} value={c!}>{c}</SelectItem>
              ))}
            </SelectContent>
          </Select>

          {/* Has phone */}
          <Select value={hasPhone} onValueChange={(v) => update("hasPhone", v)}>
            <SelectTrigger className="w-[155px]">
              <Phone className="h-3.5 w-3.5 mr-1 text-muted-foreground" />
              <SelectValue placeholder="Téléphone" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Avec ou sans tél.</SelectItem>
              <SelectItem value="yes">A un téléphone</SelectItem>
              <SelectItem value="no">Sans téléphone</SelectItem>
            </SelectContent>
          </Select>

          {/* Has email */}
          <Select value={hasEmail} onValueChange={(v) => update("hasEmail", v)}>
            <SelectTrigger className="w-[145px]">
              <Mail className="h-3.5 w-3.5 mr-1 text-muted-foreground" />
              <SelectValue placeholder="Email" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Avec ou sans email</SelectItem>
              <SelectItem value="yes">A un email</SelectItem>
              <SelectItem value="no">Sans email</SelectItem>
            </SelectContent>
          </Select>

          {/* Has LinkedIn */}
          <Select value={hasLinkedin} onValueChange={(v) => update("hasLinkedin", v)}>
            <SelectTrigger className="w-[155px]">
              <Linkedin className="h-3.5 w-3.5 mr-1 text-muted-foreground" />
              <SelectValue placeholder="LinkedIn" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Avec ou sans LinkedIn</SelectItem>
              <SelectItem value="yes">A un LinkedIn</SelectItem>
              <SelectItem value="no">Sans LinkedIn</SelectItem>
            </SelectContent>
          </Select>

          {/* Score min */}
          <div className="flex items-center gap-1.5">
            <span className="text-xs text-muted-foreground whitespace-nowrap">Score min</span>
            <Input
              type="number"
              min={0}
              max={100}
              value={scoreMin}
              onChange={(e) => update("scoreMin", e.target.value)}
              placeholder="0"
              className="w-16 h-8 text-sm"
            />
          </div>
        </div>
      )}
    </div>
  );
}
