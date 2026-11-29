"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertCircle, CalendarDays, ChevronLeft, ChevronRight, ExternalLink, RefreshCw, Video } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { cn, initialsOf } from "@/lib/utils";

type Owner = {
  id: string;
  name: string | null;
  email: string;
  image: string | null;
  googleEmail: string | null;
  available?: boolean;
};

type CalendarEvent = {
  id: string;
  iCalUID: string;
  title: string;
  description: string | null;
  startsAt: string;
  endsAt: string;
  allDay: boolean;
  status: string;
  htmlLink: string | null;
  meetLink: string | null;
  owners: Owner[];
};

const COLORS = [
  "border-sky-500/40 bg-sky-500/15 text-sky-900",
  "border-emerald-500/40 bg-emerald-500/15 text-emerald-900",
  "border-violet-500/40 bg-violet-500/15 text-violet-900",
  "border-amber-500/50 bg-amber-500/15 text-amber-900",
  "border-rose-500/40 bg-rose-500/15 text-rose-900",
];

function addDays(date: Date, amount: number) {
  const result = new Date(date);
  result.setDate(result.getDate() + amount);
  return result;
}

function startOfWeek(date: Date) {
  const result = new Date(date);
  const day = result.getDay();
  result.setDate(result.getDate() - (day === 0 ? 6 : day - 1));
  result.setHours(0, 0, 0, 0);
  return result;
}

function dateKey(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

const weekdayFormatter = new Intl.DateTimeFormat("fr-FR", { weekday: "long" });
const timeFormatter = new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", minute: "2-digit" });

export function CompanyCalendar() {
  const [week, setWeek] = useState(() => startOfWeek(new Date()));
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [accounts, setAccounts] = useState<Owner[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const days = useMemo(() => Array.from({ length: 7 }, (_, index) => addDays(week, index)), [week]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const from = week.toISOString();
      const to = addDays(week, 7).toISOString();
      const response = await fetch(`/api/google/calendar?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`, {
        cache: "no-store",
      });
      if (!response.ok) throw new Error("Impossible de charger les agendas Google.");
      const data = await response.json();
      setEvents(data.events);
      setAccounts(data.accounts);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Une erreur est survenue.");
    } finally {
      setLoading(false);
    }
  }, [week]);

  useEffect(() => {
    load();
  }, [load]);

  const visibleEvents = selected.length
    ? events.filter((event) => event.owners.some((owner) => selected.includes(owner.id)))
    : events;
  const disconnected = accounts.filter((account) => !account.available);

  function toggleAccount(id: string) {
    setSelected((current) =>
      current.includes(id) ? current.filter((item) => item !== id) : [...current, id]
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight">Agenda de l’équipe</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Tous les événements Google Calendar des collaborateurs connectés
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="icon" onClick={() => setWeek(addDays(week, -7))} aria-label="Semaine précédente">
            <ChevronLeft />
          </Button>
          <Button variant="outline" onClick={() => setWeek(startOfWeek(new Date()))}>Aujourd’hui</Button>
          <Button variant="outline" size="icon" onClick={() => setWeek(addDays(week, 7))} aria-label="Semaine suivante">
            <ChevronRight />
          </Button>
          <Button variant="secondary" size="icon" onClick={load} disabled={loading} aria-label="Actualiser">
            <RefreshCw className={cn(loading && "animate-spin")} />
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button
          onClick={() => setSelected([])}
          className={cn("rounded-full border px-3 py-1.5 text-xs transition-colors", !selected.length ? "border-gold-400/50 bg-gold-500/15 text-gold-700" : "border-black/10 text-muted-foreground hover:bg-black/5")}
        >
          Toute l’équipe
        </button>
        {accounts.map((account) => (
          <button
            key={account.id}
            onClick={() => toggleAccount(account.id)}
            className={cn("flex items-center gap-2 rounded-full border px-2.5 py-1 text-xs transition-colors", selected.includes(account.id) ? "border-gold-400/50 bg-gold-500/15 text-gold-700" : "border-black/10 text-muted-foreground hover:bg-black/5")}
          >
            <span className="flex h-5 w-5 items-center justify-center rounded-full bg-black/10 text-[9px] font-semibold">{initialsOf(account.name)}</span>
            {account.name ?? account.googleEmail ?? account.email}
            <span className={cn("h-1.5 w-1.5 rounded-full", account.available ? "bg-emerald-400" : "bg-rose-400")} />
          </button>
        ))}
      </div>

      {disconnected.length > 0 && (
        <div className="flex items-center gap-2 rounded-lg border border-amber-400/20 bg-amber-500/10 px-3 py-2 text-xs text-amber-800">
          <AlertCircle className="h-4 w-4" />
          Agenda inaccessible pour {disconnected.map((account) => account.name ?? account.email).join(", ")}. Une reconnexion Google peut être nécessaire.
        </div>
      )}

      {error ? (
        <Card><CardContent className="flex min-h-64 items-center justify-center text-sm text-rose-600">{error}</CardContent></Card>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-black/10 bg-black/[0.02]">
          <div className="grid min-w-[1050px] grid-cols-7 divide-x divide-black/10">
            {days.map((day) => {
              const key = dateKey(day);
              const dayEvents = visibleEvents.filter((event) =>
                dateKey(new Date(event.startsAt)) === key
              );
              const isToday = key === dateKey(new Date());
              return (
                <div key={key} className="min-h-[560px]">
                  <div className={cn("sticky top-0 z-10 border-b border-black/10 bg-card/95 px-3 py-3 text-center backdrop-blur", isToday && "text-gold-600")}>
                    <p className="text-[10px] font-medium uppercase tracking-wider">{weekdayFormatter.format(day)}</p>
                    <p className="mt-1 text-xl font-semibold">{day.getDate()}</p>
                  </div>
                  <div className="space-y-2 p-2">
                    {!loading && dayEvents.length === 0 && (
                      <div className="py-10 text-center text-xs text-muted-foreground/60">Aucun événement</div>
                    )}
                    {loading && <div className="h-20 animate-pulse rounded-lg bg-black/5" />}
                    {!loading && dayEvents.map((event) => {
                      const ownerIndex = accounts.findIndex((account) => account.id === event.owners[0]?.id);
                      return (
                        <div key={event.iCalUID} className={cn("rounded-lg border p-2.5", COLORS[(ownerIndex < 0 ? 0 : ownerIndex) % COLORS.length], event.status === "cancelled" && "opacity-50 line-through")}>
                          <div className="flex items-start justify-between gap-2">
                            <p className="text-xs font-semibold leading-snug">{event.title}</p>
                            {(event.meetLink || event.htmlLink) && (
                              <a href={event.meetLink ?? event.htmlLink ?? "#"} target="_blank" rel="noreferrer" className="shrink-0 opacity-70 hover:opacity-100" aria-label="Ouvrir l’événement">
                                {event.meetLink ? <Video className="h-3.5 w-3.5" /> : <ExternalLink className="h-3.5 w-3.5" />}
                              </a>
                            )}
                          </div>
                          <p className="mt-1.5 text-[10px] opacity-75">
                            {event.allDay ? "Toute la journée" : `${timeFormatter.format(new Date(event.startsAt))} – ${timeFormatter.format(new Date(event.endsAt))}`}
                          </p>
                          <p className="mt-1 truncate text-[10px] opacity-75">{event.owners.map((owner) => owner.name ?? owner.email).join(", ")}</p>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {!loading && accounts.length === 0 && !error && (
        <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-black/10 py-12 text-center">
          <CalendarDays className="h-8 w-8 text-muted-foreground" />
          <p className="text-sm font-medium">Aucun compte Google connecté</p>
          <p className="text-xs text-muted-foreground">Chaque collaborateur doit connecter son compte depuis les réglages.</p>
        </div>
      )}
    </div>
  );
}
