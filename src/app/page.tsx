import Link from 'next/link';
import Image from 'next/image';
import type { Metadata } from 'next';
import { Faq } from '@/components/ui/Faq';
import { homeFaq } from '@/content/faq';
import { photo } from '@/content/stock';
import { cities } from '@/content/cities';
import { services } from '@/content/services';
import { HeroVisual } from '@/components/hero/HeroVisual';
import { RecTimer, FlightPath } from '@/components/hero/CineWidgets';
import { ZoneChecker } from '@/components/widgets/ZoneChecker';
import { Estimator } from '@/components/widgets/Estimator';
import { ActionLink } from '@/components/actions/ActionLink';
import { ActionHub } from '@/components/actions/ActionHub';

export const metadata: Metadata = {
  title: { absolute: 'Drone Éclat · Démoussage et nettoyage de toiture par drone' },
  description: 'Démoussage de toiture, nettoyage de façade et de bardage par drone autour de Compiègne. Personne ne monte sur le toit, pas d’échafaudage. Étude gratuite sous 48 h.',
  alternates: { canonical: '/' },
};

/** Étapes réelles d'une intervention (reprises de la fiche démoussage). */
const roof = services.find((s) => s.slug === 'demoussage-toiture-drone')!;

const facts = [
  { t: 'Étude gratuite sous 48 h', d: 'Sur photos, sans déplacement ni engagement.' },
  { t: 'Personne sur le toit', d: 'Le drone travaille, vos tuiles ne sont pas piétinées.' },
  { t: 'Démarches de vol incluses', d: 'Autorisations et information du voisinage à notre charge.' },
  { t: 'Rapport photo', d: 'Avant / après et conseils d’entretien à la fin du chantier.' },
];

/** Comparaison qualitative des moyens d'accès (pas de prix : ils dépendent de chaque toiture). */
const compare: { row: string; drone: string; scaffold: string; lift: string }[] = [
  { row: 'Accès à la toiture', drone: 'Par les airs, depuis le sol', scaffold: 'Montage autour de la maison', lift: 'Camion nacelle dans la rue ou le jardin' },
  { row: 'Tuiles piétinées', drone: 'Aucune', scaffold: 'Oui, l’opérateur marche sur le toit', lift: 'Possible selon la portée' },
  { row: 'Installation', drone: 'Balisage au sol', scaffold: 'Montage et démontage', lift: 'Stationnement et calage' },
  { row: 'Jardin et abords', drone: 'Préservés', scaffold: 'Pieds d’échafaudage au sol', lift: 'Accès carrossable nécessaire' },
  { row: 'Grandes hauteurs, clochers, hangars', drone: 'Adapté', scaffold: 'Long et coûteux', lift: 'Limité par la flèche' },
];

export default function Home() {
  const moss = photo('a_toit_moussu_1');
  const heritage = photo('g_chateau_normandie');
  const drone = photo('e_drone_toiture_commons');

  return (
    <div className="cine">
      {/* 1. Héros : retour vidéo du télépilote */}
      <section className="cine-hero" aria-labelledby="hero-title">
        <HeroVisual />
        <div className="cine-osd" aria-hidden="true">
          <span className="osd-corner osd-tl" /><span className="osd-corner osd-tr" />
          <span className="osd-corner osd-bl" /><span className="osd-corner osd-br" />
          <span className="osd-rec"><i />REC <RecTimer /></span>
        </div>
        <div className="container cine-hero-body">
          <h1 id="hero-title" className="cine-h1">Votre toiture nettoyée par drone, sans échafaudage.</h1>
          <p className="cine-lede">Démoussage et traitement de toiture autour de Compiègne. Le drone fait le travail depuis les airs&nbsp;: personne ne marche sur vos tuiles.</p>
          <div className="cine-ctas">
            <ActionLink kind="brochure" className="act-btn" track="cta_hero_brochure"><span>Recevoir la brochure</span></ActionLink>
            <ActionLink kind="rappel" className="act-btn act-btn--ghost" track="cta_hero_rappel"><span className="live-dot" aria-hidden="true" /><span>Rappel en 15 min</span></ActionLink>
          </div>
        </div>
        <dl className="container cine-telemetry">
          <div><dt>Base</dt><dd>Compiègne (60)</dd></div>
          <div><dt>Rayon d’intervention</dt><dd>200 km</dd></div>
          <div><dt>Étude</dt><dd>Gratuite, sous 48 h</dd></div>
          <div className="tele-hide-sm"><dt>Accès</dt><dd>Sans échafaudage ni nacelle</dd></div>
        </dl>
      </section>

      {/* 2. Engagements concrets */}
      <section className="cine-facts" aria-label="Nos engagements">
        <ul className="container cine-facts-grid">
          {facts.map((f) => (
            <li key={f.t}><strong>{f.t}</strong><span>{f.d}</span></li>
          ))}
        </ul>
      </section>

      {/* 2 bis. Les quatre façons de passer à l'action */}
      <ActionHub id="agir" />

      {/* 3. Le problème */}
      <section className="cine-sec" aria-labelledby="pb-title">
        <div className="container cine-split">
          {moss && (
            <figure className="cine-photo cine-photo--tall">
              <Image src={`/illustrations/libres/${moss.file}`} alt={moss.caption} fill sizes="(max-width: 860px) 100vw, 45vw" />
              <figcaption>Photo d’illustration · {moss.author} ({moss.licence})</figcaption>
            </figure>
          )}
          <div className="cine-text">
            <h2 className="cine-h2">La mousse ne fait pas que salir le toit.</h2>
            <p>Elle garde l’humidité contre les tuiles. L’hiver, cette eau gèle, gonfle et fait éclater la terre cuite. Les gouttières se bouchent, l’eau stagne, la couverture vieillit plus vite.</p>
            <p>Un démoussage suivi d’un traitement adapté à votre couverture remet le toit en état de sécher normalement, et retarde le moment où il faudra le refaire.</p>
            <Link className="cine-link" href="/services/demoussage-toiture-drone/">Le démoussage de toiture en détail</Link>
          </div>
        </div>
      </section>

      {/* 4. Méthode : vraie séquence */}
      <section className="cine-sec cine-sec--raise" id="methode" aria-labelledby="method-title">
        <div className="container">
          <h2 id="method-title" className="cine-h2 cine-h2--wide">Une intervention, du premier message au rapport final.</h2>
          <FlightPath steps={roof.steps} />
          <div className="cine-ctas cine-ctas--left">
            <ActionLink kind="rdv" className="act-btn" track="cta_method_rdv"><span>Prendre rendez-vous</span></ActionLink>
            <Link href="#etude" className="cine-btn cine-btn--ghost" data-track="cta_method">Envoyer mes photos</Link>
          </div>
        </div>
      </section>

      {/* 5. Pourquoi le drone : comparaison */}
      <section className="cine-sec" aria-labelledby="cmp-title">
        <div className="container cine-cmp">
          <div className="cine-cmp-head">
            <h2 id="cmp-title" className="cine-h2">Pourquoi un drone plutôt qu’un échafaudage&nbsp;?</h2>
            <p>Le nettoyage est le même&nbsp;: c’est l’accès au toit qui change. Le prix exact dépend de votre toiture, nous le chiffrons sur photos.</p>
          </div>
          <ul className="cine-cmp-cards" aria-label="Le drone face à l’échafaudage et à la nacelle">
            {compare.map((c) => (
              <li key={c.row}><span>{c.row}</span><strong>{c.drone}</strong><small>Échafaudage&nbsp;: {c.scaffold.toLowerCase()}</small></li>
            ))}
          </ul>
          <div className="cine-table-wrap" role="region" aria-label="Comparaison des moyens d’accès" tabIndex={0}>
            <table className="cine-table">
              <thead>
                <tr><th scope="col"><span className="sr-only">Critère</span></th><th scope="col" className="is-us">Drone Éclat</th><th scope="col">Échafaudage</th><th scope="col">Nacelle</th></tr>
              </thead>
              <tbody>
                {compare.map((c) => (
                  <tr key={c.row}><th scope="row">{c.row}</th><td className="is-us">{c.drone}</td><td>{c.scaffold}</td><td>{c.lift}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* 6. Prestations */}
      <section className="cine-sec cine-sec--raise" aria-labelledby="svc-title">
        <div className="container">
          <h2 id="svc-title" className="cine-h2">Ce que nous nettoyons</h2>
          <ul className="cine-svc">
            {services.map((s, i) => (
              <li key={s.slug} className={i === 0 ? 'is-lead' : undefined}>
                <Link href={`/services/${s.slug}/`}>
                  <h3>{s.name}</h3>
                  <p>{s.summary}</p>
                  <span className="cine-link" aria-hidden="true">En savoir plus</span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* 7. Professionnels et patrimoine */}
      <section className="cine-sec" aria-labelledby="pro-title">
        <div className="container cine-split cine-split--rev">
          <div className="cine-text">
            <h2 id="pro-title" className="cine-h2">Copropriétés, entreprises, patrimoine.</h2>
            <p>Toitures industrielles de plusieurs milliers de mètres carrés, façades d’immeubles, bâtiments agricoles, édifices anciens&nbsp;: là où la nacelle atteint ses limites, le drone travaille sans arrêter votre activité.</p>
            <p>Chaque chantier est préparé avec vous&nbsp;: découpage en secteurs, créneaux, documents de sécurité.</p>
            <Link className="cine-link" href="/professionnels/entretien-batiments/">L’offre professionnels</Link>
          </div>
          {heritage && (
            <figure className="cine-photo">
              <Image src={`/illustrations/libres/${heritage.file}`} alt={heritage.caption} fill sizes="(max-width: 860px) 100vw, 50vw" />
              <figcaption>Photo d’illustration · {heritage.author} ({heritage.licence})</figcaption>
            </figure>
          )}
        </div>
      </section>

      {/* 8. SEO local : villes desservies */}
      <section className="cine-sec cine-sec--raise" aria-labelledby="zone-title">
        <div className="container">
          <div className="cine-zone-head">
            <h2 id="zone-title" className="cine-h2">Nettoyage de toiture par drone autour de Compiègne</h2>
            <p>Nous intervenons dans l’Oise et jusqu’à 200&nbsp;km de notre base&nbsp;: Hauts-de-France, nord de l’Île-de-France et Champagne. Choisissez votre ville pour voir les toitures typiques du secteur.</p>
          </div>
          <div className="cine-zone-check">
            <ZoneChecker compact />
          </div>
          <h3 className="cine-h3">Les villes où nous intervenons</h3>
          <ul className="cine-cities">
            {[...cities].sort((a, b) => a.distanceKm - b.distanceKm).map((c) => (
              <li key={c.slug}>
                <Link href={`/villes/${c.slug}/`}>
                  <span>{c.name}</span>
                  <small>{c.distanceKm === 0 ? 'Notre base' : `${c.departmentCode}, ${c.distanceKm} km`}</small>
                </Link>
              </li>
            ))}
          </ul>
          <Link className="cine-link" href="/zones-intervention/">Toutes les zones d’intervention</Link>
        </div>
      </section>

      {/* 9. FAQ */}
      <section className="cine-sec" aria-labelledby="faq-title">
        <div className="container cine-faq">
          <h2 id="faq-title" className="cine-h2">Vos questions</h2>
          <Faq items={homeFaq.slice(0, 6)} />
        </div>
      </section>

      {/* 10. Appel final : l'étude gratuite directement sur la page */}
      <section className="cine-final" id="etude" aria-labelledby="final-title">
        {drone && <Image src={`/illustrations/libres/${drone.file}`} alt="" fill sizes="100vw" className="cine-final-bg" />}
        <div className="container cine-final-grid">
          <div className="cine-final-body">
            <h2 id="final-title" className="cine-h2 cine-h2--xl">Envoyez trois photos de votre toit. On vous répond sous 48&nbsp;heures.</h2>
            <p className="cine-final-alt">Pas de photo sous la main&nbsp;? <ActionLink kind="rappel" track="cta_final_rappel">On vous rappelle en 15 min</ActionLink> ou <ActionLink kind="brochure" track="cta_final_brochure">recevez la brochure</ActionLink>.</p>
            <p className="cine-fine">Gratuit et sans engagement. <Link href="/aides-tva/">TVA à 10&nbsp;% possible sur l’entretien d’un logement de plus de deux ans.</Link></p>
          </div>
          <a href="/contact/#etude" className="act-btn act-btn--block cine-final-mobile" data-track="cta_final_photos"><span>Envoyer mes photos</span></a>
          <div className="cine-final-form">
            <Estimator />
          </div>
        </div>
      </section>
    </div>
  );
}
