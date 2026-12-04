# Suivi de visite et ville des visiteurs (avec consentement)

Ajouté le 3 décembre 2026.

## Ce que fait le site

1. **Bandeau** (`src/components/layout/ConsentBanner.tsx`) : « Refuser » et « Accepter » identiques, « Choisir » pour accepter usage par usage
   (« Préparer votre demande », et « Publicités Meta » si `NEXT_PUBLIC_META_PIXEL_ID` est défini). Choix gardé 6 mois (`de-consent`, v2).
2. **Journal de visite** (`src/lib/visit.ts`), seulement après accord : visites, provenance de chaque visite (UTM, moteur, publicité),
   pages vues et temps actif, actions utiles (vérification de zone, ouverture d'un formulaire, étapes du devis, clic téléphone).
   Il reste dans le navigateur (`de-visite`) et n'est envoyé qu'avec une demande. Retrait de l'accord = effacement.
3. **À l'envoi d'une demande** (`/api/demande`, `/api/devis`) : le serveur calcule la **ville approximative** à partir de l'adresse IP
   avec une table locale (`data/geo/`, base DB-IP Lite, France seulement) et l'appareil (famille d'OS et de navigateur).
   L'adresse IP n'est ni envoyée à un tiers ni conservée.
4. Tout part au CRM avec la demande (champs `visitor*` et `visit*`).

Si le visiteur refuse : rien n'est enregistré, les formulaires fonctionnent pareil.
Pour couper le suivi : `NEXT_PUBLIC_VISIT_TRACKING=off` (variable Railway du site, puis redéployer).

## Ce que fait le CRM (`crm/src/lib/visit-ingest.ts`)

- activité « Parcours sur le site » sur la fiche (ville, appareil, visites, provenance, intérêts, parcours, actions) ;
- le résumé est ajouté à la tâche de la demande ;
- si la demande ne donne aucune adresse (brochure, message…), la ville estimée est reprise sur la fiche avec la distance depuis Compiègne,
  marquée « (estimée) » et étiquetée `ville-estimee` ;
- étiquettes `visite-suivie`, `visiteur-recurrent`.

## Mettre à jour la table des villes (une fois par mois)

Voir l'en-tête de `scripts/build-geo-fr.py`. Licence CC BY 4.0 : le lien « IP Geolocation by DB-IP » doit rester sur les pages
Cookies et Confidentialité.
