'use client';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { site, isKnown } from '@/config/site';

/** Contact rapide flottant : discret, apparaît après le premier écran, masqué sur la page contact. */
export function QuickContact() {
  const path = usePathname();
  const [show, setShow] = useState(false);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const on = () => setShow(window.scrollY > window.innerHeight * 0.8);
    on(); window.addEventListener('scroll', on, { passive: true });
    return () => window.removeEventListener('scroll', on);
  }, []);
  useEffect(() => setOpen(false), [path]);
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('keydown', k); return () => document.removeEventListener('keydown', k);
  }, [open]);
  if (path.startsWith('/contact')) return null;
  const phone = isKnown(site.phone) ? site.phone.value : null;
  return (
    <div className="quick" data-show={show || open} data-open={open}>
      <div id="quick-panel" className="quick-panel" hidden={!open}>
        <p className="mono">Comment voulez-vous avancer&nbsp;?</p>
        <a href="/contact/#brochure" data-action="brochure" className="act-btn act-btn--block" data-track="quick_brochure"><span>Recevoir la brochure</span></a>
        <a href="/contact/#rappel" data-action="rappel" className="act-btn act-btn--ghost act-btn--block" data-track="quick_rappel"><span>Rappel en 15 min</span></a>
        <a href="/contact/#rdv" data-action="rdv" className="act-btn act-btn--ghost act-btn--block" data-track="quick_rdv"><span>Prendre rendez-vous</span></a>
        {phone && <a href={`tel:${phone.replace(/\s/g, '')}`} className="link-arrow" data-track="phone_click">Appeler le {phone}</a>}
        <a href={`mailto:${site.email.value}`} className="link-arrow">{site.email.value} <span aria-hidden="true">→</span></a>
      </div>
      <button type="button" className="quick-toggle" aria-expanded={open} aria-controls="quick-panel" onClick={() => setOpen((v) => !v)}>
        <span className="sr-only">{open ? 'Fermer le contact rapide' : 'Contact rapide'}</span>
        <svg viewBox="0 0 24 24" aria-hidden="true" width="22" height="22">
          {open ? <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            : <path d="M4 5h16v11H9l-5 4V5z" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />}
        </svg>
      </button>
    </div>
  );
}
