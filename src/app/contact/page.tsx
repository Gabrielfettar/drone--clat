import type { Metadata } from 'next';
import Link from 'next/link';
import { Estimator } from '@/components/widgets/Estimator';
import { PageHero } from '@/components/ui/PageHero';
import { Faq } from '@/components/ui/Faq';
import { site, isKnown } from '@/config/site';
import { ActionHub } from '@/components/actions/ActionHub';
import { ActionForm } from '@/components/actions/ActionForm';

export const metadata: Metadata = {
  title: 'Contact, brochure et devis gratuit',
  description: 'Recevez la brochure par e-mail, faites-vous rappeler en 15 minutes, prenez rendez-vous ou demandez une étude gratuite avec vos photos. Devis sous 48 h ouvrées.',
  alternates: { canonical: '/contact/' },
};

const faq = [
  { q: 'Le devis est-il vraiment gratuit ?', a: 'Oui. L’étude et le devis sont gratuits et sans engagement. Vous décidez ensuite, sans relance insistante.' },
  { q: 'Pourquoi ne pas afficher de prix directement ?', a: 'Le prix dépend de la surface, du matériau, de la pente, de l’état et de l’accès. Un prix automatique serait souvent faux. Nous préférons un devis précis, établi à partir de vos informations.' },
  { q: 'Que faites-vous de mes photos et coordonnées ?', a: 'Elles servent uniquement à étudier votre demande et à vous recontacter. Elles ne sont ni revendues ni utilisées à d’autres fins. Détails dans notre politique de confidentialité.' },
];

export default function ContactPage() {
  const phone = isKnown(site.phone) ? site.phone.value : null;
  const email = isKnown(site.email) ? site.email.value : null;
  return (
    <>
      <PageHero crumbs={[{ href: '/contact/', label: 'Contact' }]} eyebrow="Contact" title="Parlons de votre toit."
        lede="Brochure, rappel en 15 minutes, rendez-vous ou message : choisissez, on s’occupe du reste." />
      <ActionHub id="agir" title="Choisissez votre façon d’avancer." />
      <section className="section contact-mail" id="ecrire" aria-labelledby="ecrire-t">
        <div className="container contact-mail-grid">
          <div>
            <span className="eyebrow">Par e-mail</span>
            <h2 id="ecrire-t" className="h-1">Écrivez-nous directement.</h2>
            {email && <a className="contact-mail-link" href={`mailto:${email}`} data-track="mailto_contact">{email}</a>}
            <p className="muted">Réponse sous 24&nbsp;h ouvrées. {phone ? <>Ou appelez le <a href={`tel:${phone.replace(/\s/g, '')}`} data-track="phone_click">{phone}</a>.</> : null}</p>
          </div>
          <div className="contact-mail-form"><ActionForm kind="message" /></div>
        </div>
      </section>
      <section className="section" id="etude" aria-labelledby="etude-t">
        <div className="container">
          <span className="eyebrow">Étude détaillée</span>
          <h2 id="etude-t" className="h-1">Vous avez des photos&nbsp;? Devis sous 48&nbsp;h.</h2>
        </div>
        <div className="container layout-aside" id="formulaire">
          <Estimator />
          <aside className="aside-card" aria-label="Ce qui se passe ensuite">
            <p className="mono muted">Ce qui se passe ensuite</p>
            <ol className="contact-next">
              <li><strong>Sous 48 h ouvrées</strong><span>Nous étudions vos photos, l’adresse et l’espace aérien.</span></li>
              <li><strong>Un appel ou un e-mail</strong><span>Pour préciser ce qui manque, si besoin.</span></li>
              <li><strong>Un devis détaillé</strong><span>Prestation, durée, conditions météo, démarches incluses.</span></li>
            </ol>
            <hr />
            <Link className="link-arrow" href="/zones-intervention/">Vérifier ma zone <span aria-hidden="true">→</span></Link>
          </aside>
        </div>
      </section>
      <section className="section section--mist" aria-labelledby="cfaq">
        <div className="container faq-grid">
          <div><span className="eyebrow">Avant d’envoyer</span><h2 id="cfaq" className="h-1">Questions sur le devis.</h2></div>
          <Faq items={faq} />
        </div>
      </section>
    </>
  );
}
