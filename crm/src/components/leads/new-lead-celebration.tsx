"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { PartyPopper, X } from "lucide-react";

type InboundItem = { id: string; title: string; createdAt: string; leadId: string | null };

const KEY = "crm:last-inbound-seen";
const COLORS = ["#f59e0b", "#10b981", "#3b82f6", "#ef4444", "#8b5cf6", "#ec4899"];

function confettiPieces() {
  return Array.from({ length: 90 }, (_, i) => ({
    left: Math.random() * 100,
    delay: Math.random() * 0.6,
    duration: 2.6 + Math.random() * 1.8,
    size: 6 + Math.random() * 8,
    color: COLORS[i % COLORS.length],
    round: Math.random() > 0.5,
  }));
}

/** Shows a confetti celebration when new inbound leads arrived since the last visit. */
export function NewLeadCelebration() {
  const [items, setItems] = useState<InboundItem[]>([]);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/notifications")
      .then((r) => (r.ok ? r.json() : []))
      .then((all: InboundItem[]) => {
        if (cancelled || !Array.isArray(all) || all.length === 0) return;
        const lastSeen = localStorage.getItem(KEY);
        localStorage.setItem(KEY, all[0].createdAt);
        if (!lastSeen) return; // first visit: baseline only, no celebration
        const fresh = all.filter((a) => a.createdAt > lastSeen).slice(0, 6);
        if (fresh.length > 0) {
          setItems(fresh);
          setOpen(true);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  if (!open) return null;
  const single = items.length === 1 && items[0].leadId;

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true">
      <style>{`
        @keyframes crm-confetti-fall {
          0% { transform: translateY(-10vh) rotate(0deg); opacity: 1; }
          100% { transform: translateY(110vh) rotate(720deg); opacity: 0.6; }
        }
        @keyframes crm-pop {
          0% { transform: scale(0.6); opacity: 0; }
          60% { transform: scale(1.05); }
          100% { transform: scale(1); opacity: 1; }
        }
      `}</style>
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        {confettiPieces().map((p, i) => (
          <span
            key={i}
            className="absolute top-0"
            style={{
              left: `${p.left}%`,
              width: p.size,
              height: p.round ? p.size : p.size * 0.4,
              backgroundColor: p.color,
              borderRadius: p.round ? "50%" : 2,
              animation: `crm-confetti-fall ${p.duration}s ${p.delay}s ease-in forwards`,
            }}
          />
        ))}
      </div>
      <div
        className="relative w-full max-w-md rounded-xl border bg-card p-6 shadow-xl"
        style={{ animation: "crm-pop 0.35s ease-out" }}
      >
        <button
          onClick={() => setOpen(false)}
          className="absolute right-3 top-3 text-muted-foreground hover:text-foreground"
          aria-label="Fermer"
        >
          <X className="h-4 w-4" />
        </button>
        <div className="flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-full bg-amber-100 text-amber-600">
            <PartyPopper className="h-6 w-6" />
          </span>
          <div>
            <h2 className="text-lg font-bold">
              {items.length === 1 ? "Nouveau lead entrant !" : `${items.length} nouveaux leads entrants !`}
            </h2>
            <p className="text-sm text-muted-foreground">Détecté{items.length > 1 ? "s" : ""} pendant ton absence.</p>
          </div>
        </div>
        <ul className="mt-4 max-h-48 space-y-1.5 overflow-y-auto text-sm">
          {items.map((a) => (
            <li key={a.id} className="rounded-md bg-muted/60 px-3 py-2">
              {a.leadId ? (
                <Link href={`/leads/${a.leadId}`} onClick={() => setOpen(false)} className="font-medium text-primary hover:underline">
                  {a.title}
                </Link>
              ) : (
                a.title
              )}
            </li>
          ))}
        </ul>
        <div className="mt-5 flex justify-end gap-2">
          <button
            onClick={() => setOpen(false)}
            className="rounded-md border px-4 py-2 text-sm font-medium hover:bg-muted"
          >
            Plus tard
          </button>
          <Link
            href={single ? `/leads/${items[0].leadId}` : "/leads"}
            onClick={() => setOpen(false)}
            className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90"
          >
            Voir le{items.length > 1 ? "s" : ""} lead{items.length > 1 ? "s" : ""}
          </Link>
        </div>
      </div>
    </div>
  );
}
