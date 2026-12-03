'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { adsAvailable, consentNeeded, readConsent, saveConsent, visitAvailable, CONSENT_OPEN_EVENT } from '@/lib/consent';

/**
 * Bandeau de consentement (CNIL) : « Refuser » est aussi simple et visible qu'« Accepter »,
 * rien n'est collecté avant un accord, et « Choisir » permet d'accepter usage par usage.
 * Le choix se modifie à tout moment avec le lien « Gérer les cookies » du pied de page.
 */
export function ConsentBanner() {
  const [open, setOpen] = useState(false);
  const [detail, setDetail] = useState(false);
  const [pick, setPick] = useState({ visit: false, ads: false });

  useEffect(() => {
    if (!consentNeeded()) return;
    if (!readConsent()) setOpen(true);
    const reopen = () => {
      const c = readConsent();
      setPick({ visit: c?.visit ?? false, ads: c?.ads ?? false });
      setDetail(true);
      setOpen(true);
    };
    window.addEventListener(CONSENT_OPEN_EVENT, reopen);
    return () => window.removeEventListener(CONSENT_OPEN_EVENT, reopen);
  }, []);

  if (!open) return null;
  const ads = adsAvailable(), visit = visitAvailable();
  const choose = (c: { visit: boolean; ads: boolean }) => { saveConsent(c); setOpen(false); setDetail(false); };

  return (
    <div className="cbar" role="dialog" aria-live="polite" aria-label="Vos données sur ce site" data-detail={detail}>
      <p className="cbar-text">
        <strong>Un devis prêt plus vite.</strong>{' '}
        {visit ? 'Votre ville approximative et les pages consultées nous aident à préparer votre réponse' : 'Nos publicités sont mesurées avec le Pixel de Meta'}
        {visit && ads ? ', et à mesurer nos publicités' : ''}. Seulement si vous acceptez. <Link href="/cookies/">Détails</Link>
      </p>

      {detail && (
        <div className="cbar-options">
          {visit && (
            <label className="cbar-opt">
              <input type="checkbox" checked={pick.visit} onChange={(e) => setPick((p) => ({ ...p, visit: e.target.checked }))} />
              <span><b>Préparer votre demande</b><small>Ville estimée d’après votre connexion, pages vues, appareil. Transmis seulement avec un formulaire envoyé.</small></span>
            </label>
          )}
          {ads && (
            <label className="cbar-opt">
              <input type="checkbox" checked={pick.ads} onChange={(e) => setPick((p) => ({ ...p, ads: e.target.checked }))} />
              <span><b>Publicités Meta</b><small>Pixel Facebook et Instagram : mesure et ciblage de nos publicités.</small></span>
            </label>
          )}
        </div>
      )}

      <div className="cbar-actions">
        {detail ? (
          <button type="button" className="cbar-btn cbar-btn--wide" onClick={() => choose(pick)}>Enregistrer</button>
        ) : (
          <button type="button" className="cbar-link" onClick={() => setDetail(true)}>Choisir</button>
        )}
        <button type="button" className="cbar-btn" onClick={() => choose({ visit: false, ads: false })}>Refuser</button>
        <button type="button" className="cbar-btn" onClick={() => choose({ visit: true, ads: true })}>Accepter</button>
      </div>
    </div>
  );
}

/** Lien du pied de page pour revoir son choix. */
export function ConsentLink() {
  if (!consentNeeded()) return null;
  return <button type="button" className="footer-linklike" onClick={() => window.dispatchEvent(new Event(CONSENT_OPEN_EVENT))}>Gérer les cookies</button>;
}
