# Drone Éclat — CRM

CRM commercial et suivi des chantiers de Drone Éclat (nettoyage par drone, base à Compiègne, rayon de 200 km).
Repris de l'ancien CRM FormTech et adapté au métier : particuliers, syndics, entreprises, agricole, patrimoine.

## Ce qu'il fait

- **Demandes du site** : chaque demande de devis arrive toute seule (envoi direct du site sur `/api/inbound/devis`, plus relecture du Google Sheet toutes les 10 min). Fiche créée, adresse géocodée, distance depuis Compiègne, tâche « Rappeler et chiffrer » à 24 h, opportunité créée. Un client déjà connu n'est pas dupliqué.
- **Prospects** : particuliers et pros, type de client, bien à traiter (bâtiment, matériau, surface, services), lien Géoportail, SIREN → Pappers.
- **Pipeline** : Demande reçue → Étude / visite → Devis envoyé → Relance → Signé / Perdu. Les étapes avancent seules (RDV, devis, chantier).
- **Chantiers** (`/interventions`) : planning par jour, préparation du vol (zone, autorisation, produits, météo), photos avant/après, TVA 10 % ou 20 %, facturation. Le chantier va dans l'agenda Google du pilote. Chantier terminé → tâche « Demander un avis client » et relance d'entretien à environ 2 ans.
- **Équipes terrain** (`/team`) : l'administrateur crée les profils des pilotes, équipes de nettoyage et prestataires (société, SIRET, ville de départ, prestations maîtrisées, matériel) et leur accès. Sur un chantier, le CRM propose la personne la plus proche qui maîtrise la prestation et signale qui est déjà pris ce jour-là ; on choisit un responsable et des équipiers, invités dans Google Agenda.
- **Espace « Mes chantiers »** (`/mes-chantiers`, pensé pour le téléphone) : chaque pilote ou équipe ne voit que ses chantiers (date, horaires, adresse avec Google Maps et Waze, client à appeler, consignes de vol, équipe), sans les montants ni le reste du CRM. Sur place : « Je démarre », compte rendu, liens photos, « Chantier terminé ».
- **Emails** : boîtes mail connectées, boîte de réception, campagnes, préchauffage, brouillons de réponse par Claude.
- **Téléphone intégré** : bouton « Appeler » sur chaque fiche et « Appeler cette liste » sur les prospects. L'appel passe par le navigateur (Twilio Voice), un panneau suit l'appel (micro, raccrocher, notes), puis on qualifie : visite prise, à rappeler, pas intéressé… L'appel, sa durée, la tâche de rappel ou le rendez-vous s'enregistrent sur la fiche. En session, le prospect suivant est appelé après chaque qualification. Le compte Twilio se règle dans le CRM, menu **Téléphonie** : identifiant du compte, jeton (vérifié auprès de Twilio, gardé chiffré, jamais réaffiché) et numéro affiché choisi parmi les numéros du compte. Toute personne qui peut appeler peut le régler, et chacun peut choisir son propre numéro affiché. Les variables `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_CALLER_ID` restent un réglage de secours.
- **Dialer 3 lignes** (service `dialer/` séparé, optionnel) : pour la prospection en volume ; ses appels reviennent aussi sur les fiches.
- **Devis** (`/quotes`) : création depuis la fiche prospect (client, chantier et prestations préremplis), lignes avec remises, TVA 20 / 10 / 5,5 % ou franchise, numérotation DEV-AAAA-NNNN, PDF, envoi par e-mail depuis une boîte connectée avec lien d'acceptation en ligne. Le client accepte ou refuse depuis le lien ; un devis accepté crée le chantier « à planifier » et passe l'opportunité à « Signé ». Les mentions légales viennent des variables `COMPANY_*` : tant qu'il en manque une, l'envoi est bloqué.
- **Tarifs** : aucun prix n'est inventé. Grille à deux paliers (le m² sous un seuil, le m² au-delà, minimum par devis) réglée par variables (`PRICE_M2_SMALL`, `PRICE_M2_LARGE`, `PRICE_LARGE_FROM_M2`, `PRICE_MINIMUM`). Sans surface connue, la demande reste « à chiffrer ».

## Mise en ligne sur Railway

Dans le projet Railway « drone-eclat » :

1. **New → Database → PostgreSQL**.
2. **New → GitHub Repo → drone--clat**, puis dans *Settings* du service : **Root Directory = `crm`**. Le fichier `crm/railway.json` règle le build et le démarrage (schéma de base synchronisé et comptes créés au premier lancement).
3. Variables du service (voir `.env.example`) : au minimum `DATABASE_URL` (référence `${{Postgres.DATABASE_URL}}`), `AUTH_SECRET`, `NEXTAUTH_URL`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`.
4. *Settings → Networking → Generate Domain* (ou le sous-domaine `crm.` une fois le domaine acheté branché).
5. Pour les demandes du site : même `CRM_INBOUND_SECRET` sur le site et le CRM, et `CRM_INBOUND_URL=<url du CRM>/api/inbound/devis` côté site.

La page **Réglages → Intégrations** montre ce qui est branché et ce qui manque.

## En local

```bash
cp .env.example .env   # remplir DATABASE_URL, AUTH_SECRET, ADMIN_EMAIL, ADMIN_PASSWORD
npm install --legacy-peer-deps
npm run db:push && npm run db:seed
npm run dev
```

Vérifications : `npx tsc --noEmit`, `npm test`, `npm run build`.

## Règles de contenu

Jamais « certifié DGAC », jamais de biocide présenté comme « écologique » ou « naturel », TVA à 10 % seulement pour les logements de plus de 2 ans. Ces règles sont dans `src/lib/business.ts` et sont données à Claude à chaque génération.
