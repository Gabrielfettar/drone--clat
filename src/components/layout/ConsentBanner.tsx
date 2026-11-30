'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { consentNeeded, readConsent, saveConsent, CONSENT_OPEN_EVENT } from '@/lib/consent';

/**
 * Bandeau de consentement (CNIL) : affiché seulement si un service publicitaire est actif (Pixel Meta).
 * « Refuser » est aussi simple et aussi visible qu'« Accepter » ; rien n'est déposé avant un accord.
 * Le choix se modifie à tout moment avec le lien « Gérer les cookies » du pied de page.
 */
export function ConsentBanner() {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!consentNeeded()) return;
    if (!readConsent()) setOpen(true);
    const reopen = () => setOpen(true);
    window.addEventListener(CONSENT_OPEN_EVENT, reopen);
    return () => window.removeEventListener(CONSENT_OPEN_EVENT, reopen);
  }, []);

  if (!open) return null;
  const choose = (ads: boolean) => { saveConsent(ads); setOpen(false); };

  return (
    <div className="cookie-banner" role="dialog" aria-live="polite" aria-label="Cookies publicitaires">
      <p className="cookie-banner-text">
        Avec votre accord, nous utilisons le Pixel de Meta (Facebook, Instagram) pour mesurer l’efficacité de nos publicités et les montrer aux bonnes personnes.
        Sans accord, rien n’est déposé et le site fonctionne de la même façon. <Link href="/cookies/">En savoir plus</Link>
      </p>
      <div className="cookie-banner-actions">
        <button type="button" className="btn btn--ghost" onClick={() => choose(false)}>Refuser</button>
        <button type="button" className="btn btn--ghost" onClick={() => choose(true)}>Accepter</button>
      </div>
    </div>
  );
}

/** Lien du pied de page pour revoir son choix. */
export function ConsentLink() {
  if (!consentNeeded()) return null;
  return <button type="button" className="footer-linklike" onClick={() => window.dispatchEvent(new Event(CONSENT_OPEN_EVENT))}>Gérer les cookies</button>;
}
