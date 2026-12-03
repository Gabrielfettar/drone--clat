'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { ActionForm } from './ActionForm';
import { REQUEST_KINDS, type RequestKind } from '@/lib/requests';
import { track } from '@/components/layout/Analytics';

const TABS: { k: RequestKind; label: string }[] = [
  { k: 'brochure', label: 'Brochure' },
  { k: 'rappel', label: 'Rappel' },
  { k: 'rdv', label: 'RDV' },
  { k: 'message', label: 'Message' },
];
const isKind = (s: string): s is RequestKind => (REQUEST_KINDS as readonly string[]).includes(s);

/**
 * Fenêtre des appels à l'action, montée une fois pour tout le site.
 * Tout lien portant data-action="brochure|rappel|rdv|message" l'ouvre (sans JS, il mène à /contact/#…).
 * Sur téléphone, elle s'affiche en feuille qui monte du bas de l'écran.
 */
export function ActionDialog() {
  const ref = useRef<HTMLDialogElement>(null);
  const [kind, setKind] = useState<RequestKind | null>(null);
  const path = usePathname();

  const open = useCallback((k: RequestKind) => {
    setKind(k);
    const d = ref.current;
    if (d && !d.open) { d.showModal(); document.documentElement.classList.add('act-lock'); }
    track(`cta_${k}_ouvert`);
  }, []);
  const close = useCallback(() => ref.current?.close(), []);

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey) return;
      const a = (e.target as HTMLElement | null)?.closest<HTMLElement>('[data-action]');
      const k = a?.dataset.action ?? '';
      if (!a || !isKind(k)) return;
      e.preventDefault();
      open(k);
    };
    document.addEventListener('click', onClick);
    return () => document.removeEventListener('click', onClick);
  }, [open]);

  // Lien direct (/contact/#rappel, e-mail, publicité) : ouvre la bonne fenêtre à l'arrivée.
  useEffect(() => {
    const h = window.location.hash.slice(1);
    if (isKind(h)) { open(h); history.replaceState(null, '', window.location.pathname + window.location.search); }
  }, [path, open]);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    const onClose = () => { document.documentElement.classList.remove('act-lock'); window.setTimeout(() => setKind(null), 250); };
    // Clic sur le voile (hors du panneau) : ferme.
    const onDown = (e: MouseEvent) => { if (e.target === d) close(); };
    d.addEventListener('close', onClose);
    d.addEventListener('click', onDown);
    return () => { d.removeEventListener('close', onClose); d.removeEventListener('click', onDown); };
  }, [close]);

  return (
    <dialog ref={ref} className="act-dialog" aria-label="Nous contacter">
      <div className="act-sheet">
        <span className="act-grab" aria-hidden="true" />
        <div className="act-tabs" role="tablist" aria-label="Choisir">
          {TABS.map((t) => (
            <button key={t.k} type="button" role="tab" aria-selected={kind === t.k} onClick={() => setKind(t.k)}>{t.label}</button>
          ))}
        </div>
        <button type="button" className="act-close" onClick={close} aria-label="Fermer"><svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg></button>
        <div className="act-body" key={kind ?? 'none'}>
          {kind && <ActionForm kind={kind} onSwitch={setKind} autoFocus={false} />}
        </div>
      </div>
    </dialog>
  );
}
