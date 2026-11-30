'use client';
import { useEffect } from 'react';
import { captureAttribution } from '@/lib/attribution';

/** Lit l'origine de la visite au premier affichage (voir src/lib/attribution.ts). */
export function AttributionInit() {
  useEffect(() => { captureAttribution(); }, []);
  return null;
}
