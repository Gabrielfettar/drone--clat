import Link from 'next/link';
import type { Metadata } from 'next';
import '../pages-b.css';
import { PageHero } from '@/components/ui/PageHero';

export const metadata: Metadata = {
  title: 'Cookies et stockage local',
  description: 'Suivi de visite et cookies publicitaires uniquement avec votre accord, refus aussi simple que l’acceptation. Mesure d’audience sans cookie.',
  alternates: { canonical: '/cookies/' },
  robots: { index: true, follow: true },
};

export default function CookiesPage() {
  return (
    <>
      <PageHero
        crumbs={[{ href: '/cookies/', label: 'Cookies' }]}
        eyebrow="Informations légales"
        title="Cookies et stockage local"
        lede="Aucun cookie publicitaire sans votre accord, et refuser est aussi simple qu’accepter. Voici précisément ce que le site enregistre, et pourquoi."
      />

      <section className="section">
        <div className="container pb-legal">
          <p className="notice notice--warning" role="note">
            Document provisoire, à faire valider par un juriste avant la mise en ligne, notamment la configuration de la mesure d’audience au regard des recommandations de la CNIL.
          </p>

          <div className="prose">
            <h2>Préparer votre demande : seulement avec votre accord</h2>
            <p>Si vous l’acceptez dans le bandeau (« Accepter », ou « Choisir » puis « Préparer votre demande »), le site tient un <strong>journal de votre visite</strong> dans votre navigateur : dates et nombre de visites, site ou campagne d’où vous venez, pages consultées et temps passé, et quelques actions utiles (vérification de votre zone, ouverture d’un formulaire, étapes de la demande d’étude).</p>
            <p>Ce journal <strong>reste sur votre appareil</strong>. Il ne nous est transmis que si vous nous envoyez vous-même une demande (étude, brochure, rappel, rendez-vous, message). À ce moment-là, notre serveur en déduit aussi votre <strong>ville approximative</strong> d’après votre connexion internet, ainsi que le type de votre appareil (mobile ou ordinateur, système, navigateur). La ville est calculée sur notre propre serveur avec une base de données de géolocalisation (<a href="https://db-ip.com" target="_blank" rel="noopener noreferrer">IP Geolocation by DB-IP</a>) : votre adresse IP n’est envoyée à aucun service extérieur et n’est pas conservée. Nous ne cherchons jamais votre position précise.</p>
            <p>Ces informations sont jointes à votre demande pour la préparer : savoir si vous êtes dans notre zone d’intervention, ce qui vous intéresse, et vous répondre plus vite. Elles ne sont ni revendues ni utilisées pour de la publicité. Si vous refusez, rien n’est enregistré, et tous les formulaires fonctionnent exactement de la même façon.</p>

            <h2>Cookies publicitaires : seulement avec votre accord</h2>
            <p>Nous faisons connaître Drone Éclat par des publicités sur Facebook et Instagram. Si vous l’acceptez dans le bandeau affiché à votre première visite, le site charge le <strong>Pixel de Meta</strong> (Meta Platforms Ireland Ltd.). Il sert à mesurer combien de visiteurs venus d’une publicité demandent une étude, et à montrer nos publicités aux personnes susceptibles d’être intéressées.</p>
            <p>Si vous refusez, ou tant que vous n’avez rien choisi, le Pixel n’est pas chargé et aucun de ces cookies n’est déposé. Le site fonctionne exactement de la même façon. Vous pouvez changer d’avis à tout moment avec le lien « Gérer les cookies » en bas de chaque page.</p>
            <p>Si vous avez accepté et que vous envoyez une demande d’étude, nous transmettons aussi à Meta, depuis notre serveur, le fait qu’une demande a été envoyée, accompagné de votre adresse e-mail et de votre téléphone <strong>sous forme chiffrée irréversible</strong> (empreinte SHA-256) : Meta peut ainsi rapprocher la demande de la publicité vue, sans recevoir ces informations en clair. Sans votre accord, rien n’est transmis à Meta.</p>

            <h2>Ce qui est enregistré sur votre appareil</h2>
          </div>
          <div className="pb-table-wrap prose" style={{ maxWidth: 'none' }}>
            <table>
              <caption className="sr-only">Éléments enregistrés par le site</caption>
              <thead><tr><th scope="col">Nom</th><th scope="col">Type</th><th scope="col">Finalité</th><th scope="col">Durée</th></tr></thead>
              <tbody>
                <tr>
                  <th scope="row"><code>_fbp</code>, <code>_fbc</code></th>
                  <td>Cookies du Pixel de Meta (uniquement si vous acceptez)</td>
                  <td>Mesurer les demandes d’étude venues de nos publicités Facebook et Instagram, et cibler ces publicités.</td>
                  <td>90 jours</td>
                </tr>
                <tr>
                  <th scope="row"><code>de-visite</code></th>
                  <td>Stockage local du navigateur (localStorage), uniquement si vous acceptez « Préparer votre demande »</td>
                  <td>Journal de votre visite (provenance, pages vues, temps passé, actions utiles), joint à une demande que vous envoyez.</td>
                  <td>6 mois au plus ; effacé dès que vous retirez votre accord</td>
                </tr>
                <tr>
                  <th scope="row"><code>de-consent</code></th>
                  <td>Stockage local du navigateur (localStorage)</td>
                  <td>Retenir vos choix (par usage) pour ne pas vous reposer la question à chaque page.</td>
                  <td>6 mois, puis la question vous est reposée</td>
                </tr>
                <tr>
                  <th scope="row"><code>de-prep</code></th>
                  <td>Stockage local du navigateur (localStorage)</td>
                  <td>Mémoriser les cases que vous cochez dans la liste « Six choses à préparer avant notre passage ».</td>
                  <td>Jusqu’à ce que vous effaciez les données du site dans votre navigateur</td>
                </tr>
              </tbody>
            </table>
          </div>

          <div className="prose">
            <p>Les éléments <code>de-prep</code> et <code>de-consent</code> restent sur votre appareil : ils ne sont jamais envoyés à nos serveurs ni à un tiers, et servent uniquement le service que vous utilisez. À ce titre, ils ne nécessitent pas de consentement préalable.</p>
            <p>Pour la supprimer, effacez les données de navigation du site dans les réglages de votre navigateur (rubrique « cookies et données de site »).</p>

            <h2>Mesure d’audience sans cookie</h2>
            <p>Si elle est activée, la fréquentation du site est mesurée avec <strong>Plausible Analytics</strong>. Cet outil ne dépose aucun cookie, n’enregistre rien sur votre appareil et n’utilise pas d’identifiant persistant. Il produit des statistiques agrégées (pages consultées, site de provenance, type d’appareil, clics sur certains boutons comme « Demander une étude ») qui ne permettent pas de vous identifier ni de vous suivre d’un site à l’autre.</p>

            <h2>Formulaire de devis</h2>
            <p>Les formulaires ne déposent pas de cookie. Les informations que vous y saisissez sont envoyées uniquement lorsque vous validez votre demande, accompagnées du journal de visite et de votre ville approximative seulement si vous avez accepté « Préparer votre demande ». Leur traitement est décrit dans la <Link href="/confidentialite/">politique de confidentialité</Link>.</p>

            <h2>Si cela change</h2>
            <p>Si nous ajoutons un autre service qui dépose des cookies non indispensables, nous mettrons cette page à jour et nous vous demanderons votre accord avant tout dépôt, avec la possibilité de refuser aussi simplement que d’accepter.</p>

            <p className="pb-updated">Dernière mise à jour : <time dateTime="2026-12-03">3 décembre 2026</time></p>
          </div>
        </div>
      </section>
    </>
  );
}
