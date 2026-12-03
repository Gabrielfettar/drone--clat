# Appels à l'action du site (décembre 2026)

Quatre actions courtes, accessibles partout (en-tête, héros, barre mobile, pied de page, page contact) :

| Action | Champs | Ce qui se passe |
|---|---|---|
| **Recevoir la brochure** (action principale) | prénom, nom, téléphone, e-mail | PDF envoyé par e-mail (pièce jointe). Prospect créé dans le CRM, étiquette `brochure`, tâche « Appeler après la brochure » à J+1. |
| **Rappel en 15 min** | prénom, téléphone | Tâche **URGENTE** dans le CRM, échéance = heure promise au visiteur, étiquette `rappel-15min`. Promesse valable tout le temps (choix du 03/12/2026). |
| **Prendre rendez-vous** | type (visite / appel), jour, créneau, coordonnées, code postal | Tâche « Confirmer le rendez-vous » (2 h), étiquette `rdv-site`. |
| **Message** | prénom, e-mail, téléphone facultatif, message | Tâche « Répondre au message » (4 h), étiquette `message-site`. |

Code : `src/components/actions/` (fenêtre, formulaires, tuiles), `src/lib/requests.ts` (schéma, horaires), `src/app/api/demande/route.ts` (envoi).
Côté CRM : `crm/src/lib/site-requests.ts` (tâche et libellés par type), branché dans `ingestWebsiteLead`. Même point d'entrée que les devis (`CRM_INBOUND_URL`), aucune nouvelle variable.

## Réglages

- **Horaires de rappel** : `site.callback.hours` dans `src/config/site.ts` (`null` = tout le temps, réglage actuel).
- **Envoi de la brochure** : par la boîte mail connectée au CRM (menu Boîtes mail). Rien à régler sur le site.
- **Facultatif** : `RESEND_API_KEY`, `LEAD_FROM_EMAIL`, `LEAD_TO_EMAIL` sur le site ajoutent une notification interne, les accusés de réception (rappel, rendez-vous, message) et un envoi de secours de la brochure.
- **Brochure** : `node scripts/build-brochure.mjs` régénère `public/brochure/drone-eclat-brochure.pdf` (et la copie `crm/public/brochure/`) à partir de la mise en page du script (images dans `brochure/img/`). Aucun prix, aucun avis : uniquement des faits déjà publiés sur le site.

## Avis clients

Aucune note ni aucun badge d'avis n'est affiché tant que la page d'avis publique n'existe pas avec de vrais avis vérifiables (pratique commerciale trompeuse sinon, art. L121-2 et suivants du Code de la consommation).
