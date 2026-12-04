'use client';
import { useEffect } from 'react';
import { usePathname } from 'next/navigation';
import { CONSENT_EVENT, type ConsentChoice } from '@/lib/consent';
import { recordPage, watchVisibility } from '@/lib/visit';

/** Tient le journal de visite (src/lib/visit.ts), seulement après accord du visiteur. */
export function VisitInit() {
  const pathname = usePathname();
  useEffect(() => { recordPage(pathname); }, [pathname]);
  useEffect(() => {
    const stop = watchVisibility();
    // Accord donné en cours de visite : la page affichée est notée tout de suite.
    const onChange = (e: Event) => { if ((e as CustomEvent<ConsentChoice>).detail?.visit) recordPage(window.location.pathname); };
    window.addEventListener(CONSENT_EVENT, onChange);
    return () => { stop(); window.removeEventListener(CONSENT_EVENT, onChange); };
  }, []);
  return null;
}
