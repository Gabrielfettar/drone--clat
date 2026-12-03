import Link from 'next/link';
import { ActionLink } from '@/components/actions/ActionLink';

/**
 * Appel à l'action de fin de page : brochure en premier, rappel en 15 min ensuite,
 * l'étude détaillée (ou le lien propre à la page) en lien discret.
 */
export function CtaBand({ title, text, cta = 'Décrire mon chantier', href = '/contact/', secondary }: {
  title: string; text: string; cta?: string; href?: string; secondary?: { href: string; label: string };
}) {
  return (
    <section className="section section--ink cta-band" aria-labelledby="cta-band-title">
      <div className="container cta-band-inner">
        <div>
          <span className="eyebrow">Passez à l’action</span>
          <h2 id="cta-band-title" className="h-1">{title}</h2>
        </div>
        <div className="cta-band-side">
          <p className="lede">{text}</p>
          <div className="cta-row">
            <ActionLink kind="brochure" className="act-btn" track="cta_band_brochure"><span>Recevoir la brochure</span></ActionLink>
            <ActionLink kind="rappel" className="act-btn act-btn--ghost" track="cta_band_rappel"><span>Rappel en 15 min</span></ActionLink>
          </div>
          <p className="cta-band-more">
            <Link href={href} data-track="cta_band">{cta}</Link>
            {secondary && <> · <Link href={secondary.href}>{secondary.label}</Link></>}
          </p>
        </div>
      </div>
    </section>
  );
}
