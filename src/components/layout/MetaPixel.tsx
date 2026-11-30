'use client';
import { useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { adsAllowed, CONSENT_EVENT, type ConsentChoice } from '@/lib/consent';

/**
 * Pixel Meta, chargé uniquement si NEXT_PUBLIC_META_PIXEL_ID est défini ET si le visiteur a accepté
 * les cookies publicitaires. Retrait du consentement : le Pixel n'envoie plus rien (rechargement de page).
 */
type Fbq = ((...args: unknown[]) => void) & { callMethod?: (...a: unknown[]) => void; queue?: unknown[]; loaded?: boolean; version?: string; push?: unknown };
declare global { interface Window { fbq?: Fbq; _fbq?: Fbq } }

const PIXEL_ID = process.env.NEXT_PUBLIC_META_PIXEL_ID;

function loadPixel(id: string) {
  if (window.fbq) return;
  const q: unknown[] = [];
  const fbq = function (...args: unknown[]) {
    if (fbq.callMethod) fbq.callMethod(...args);
    else q.push(args);
  } as Fbq;
  fbq.queue = q;
  fbq.push = fbq;
  fbq.loaded = true;
  fbq.version = '2.0';
  window.fbq = fbq;
  window._fbq = fbq;
  const s = document.createElement('script');
  s.async = true;
  s.src = 'https://connect.facebook.net/fr_FR/fbevents.js';
  document.head.appendChild(s);
  fbq('init', id);
}

export function MetaPixel() {
  const pathname = usePathname();
  const [on, setOn] = useState(false);
  const last = useRef<string | null>(null);

  useEffect(() => {
    if (!PIXEL_ID) return;
    setOn(adsAllowed());
    const onChange = (e: Event) => {
      const c = (e as CustomEvent<ConsentChoice>).detail;
      if (c?.ads) setOn(true);
      else if (window.fbq) window.location.reload(); // retrait : on décharge le Pixel
      else setOn(false);
    };
    window.addEventListener(CONSENT_EVENT, onChange);
    return () => window.removeEventListener(CONSENT_EVENT, onChange);
  }, []);

  useEffect(() => {
    if (!PIXEL_ID || !on) return;
    loadPixel(PIXEL_ID);
    if (last.current !== pathname) {
      last.current = pathname;
      window.fbq?.('track', 'PageView');
    }
  }, [on, pathname]);

  return null;
}

/** Événement Meta (ex. « Lead ») ; eventId = même identifiant que l'envoi serveur, pour éviter le double comptage. */
export function metaTrack(event: string, params: Record<string, string | number> = {}, eventId?: string) {
  if (!PIXEL_ID || typeof window === 'undefined' || !window.fbq || !adsAllowed()) return;
  window.fbq('track', event, params, eventId ? { eventID: eventId } : undefined);
}
