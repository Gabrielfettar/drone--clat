import { ActionLink } from './ActionLink';
import { site, isKnown } from '@/config/site';

/** Les quatre façons de passer à l'action, en tuiles animées. */
export function ActionHub({ title = 'Un clic. On s’occupe du reste.', id }: { title?: string; id?: string }) {
  const mail = isKnown(site.email) ? site.email.value : null;
  return (
    <section className="act-hub" id={id} aria-labelledby={`${id ?? 'hub'}-t`}>
      <div className="container">
        <h2 id={`${id ?? 'hub'}-t`} className="act-hub-title">{title}</h2>
        <ul className="act-tiles">
          <li className="act-tile act-tile--lead">
            <ActionLink kind="brochure" className="act-tile-link">
              <span className="act-ico act-ico--doc" aria-hidden="true"><i /><i /><i /></span>
              <span className="act-tile-k">Brochure gratuite</span>
              <strong>Tout comprendre en 2 minutes.</strong>
              <span className="act-tile-go">Recevoir par e-mail</span>
            </ActionLink>
          </li>
          <li className="act-tile">
            <ActionLink kind="rappel" className="act-tile-link">
              <span className="act-ico act-ico--ring" aria-hidden="true"><i /></span>
              <span className="act-tile-k">Rappel immédiat</span>
              <strong>Rappelé en 15 min.</strong>
              <span className="act-tile-go">Laisser mon numéro</span>
            </ActionLink>
          </li>
          <li className="act-tile">
            <ActionLink kind="rdv" className="act-tile-link">
              <span className="act-ico act-ico--cal" aria-hidden="true"><i /></span>
              <span className="act-tile-k">Rendez-vous</span>
              <strong>Visite gratuite, à votre heure.</strong>
              <span className="act-tile-go">Choisir un créneau</span>
            </ActionLink>
          </li>
          <li className="act-tile">
            <ActionLink kind="message" className="act-tile-link">
              <span className="act-ico act-ico--mail" aria-hidden="true"><i /></span>
              <span className="act-tile-k">Par e-mail</span>
              <strong>Une question&nbsp;? Écrivez.</strong>
              <span className="act-tile-go">{mail ?? 'Écrire un message'}</span>
            </ActionLink>
          </li>
        </ul>
      </div>
    </section>
  );
}
