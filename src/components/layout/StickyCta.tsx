'use client';
import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';

/**
 * Barre d'action mobile : brochure et rappel en 15 min, toujours à portée de pouce.
 * Apparaît après le premier écran, se masque près du pied de page et quand le clavier est ouvert.
 */
export function StickyCta() {
  const path = usePathname();
  const [show, setShow] = useState(false);
  useEffect(() => {
    const footer = document.querySelector('.site-footer');
    const onScroll = () => {
      const nearFooter = footer ? footer.getBoundingClientRect().top < window.innerHeight - 40 : false;
      const typing = document.activeElement instanceof HTMLInputElement || document.activeElement instanceof HTMLTextAreaElement;
      setShow(window.scrollY > window.innerHeight * 0.5 && !nearFooter && !typing);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    document.addEventListener('focusin', onScroll);
    document.addEventListener('focusout', onScroll);
    return () => { window.removeEventListener('scroll', onScroll); document.removeEventListener('focusin', onScroll); document.removeEventListener('focusout', onScroll); };
  }, [path]);
  return (
    <div className="sticky-cta" data-show={show} aria-hidden={!show}>
      <a className="act-btn" href="/contact/#brochure" data-action="brochure" data-track="cta_sticky_brochure" tabIndex={show ? 0 : -1}><span>Brochure gratuite</span></a>
      <a className="act-btn act-btn--ghost" href="/contact/#rappel" data-action="rappel" data-track="cta_sticky_rappel" tabIndex={show ? 0 : -1}>
        <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M6.6 10.8a15.1 15.1 0 006.6 6.6l2.2-2.2a1 1 0 011-.25 11.4 11.4 0 003.6.6 1 1 0 011 1V20a1 1 0 01-1 1A17 17 0 013 4a1 1 0 011-1h3.5a1 1 0 011 1 11.4 11.4 0 00.6 3.6 1 1 0 01-.25 1z" /></svg>
        <span>Rappel 15 min</span>
      </a>
    </div>
  );
}
