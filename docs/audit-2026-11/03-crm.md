# Audit 03 — CRM, back-office, données, automatisation (Drone Éclat)

Périmètre : `crm/` (Next.js 15, Prisma 5.22 / PostgreSQL, Auth.js, Tailwind/Radix) et `dialer/` (Express + Twilio).
Référence : cahier des charges, PARTIES 9, 10, 11, 12, 15, 17, 21.
Mode : lecture seule sur le code. Aucun fichier suivi par git n'a été modifié par cet audit.
Chemins relatifs à `/home/claude/gabrielfettar/drone--clat/`.

Remarque : pendant l'audit, d'autres intervenants ont modifié le dépôt (commit `2aa2030`, puis modifications non commitées dont `crm/src/lib/lead-ingest.ts` : ajout de la source d'acquisition, +3 lignes). Les vérifications ci-dessous ont été lancées avant cette dernière modification.

---

## 0. Verdict en cinq lignes

1. Le CRM existant est un **bon outil de prospection et de suivi de chantier** (demandes du site, pipeline, chantiers, équipes terrain, boîtes mail, campagnes, dialer). Il est typé, testé (37 tests) et compile sans erreur.
2. Il **ne couvre pas** le cœur « gestion » du cahier des charges : **aucun module devis** (ni lignes, ni numérotation, ni PDF, ni envoi, ni acceptation), **aucune facture, aucun encaissement, aucune dépense**, **aucune gestion documentaire**, **aucun CMS**, **aucun moteur d'automatisation paramétrable**, **aucun registre d'appareils ni maintenance**.
3. Le **tableau de bord affiche des chiffres inventés** dans deux cas (voir 3.1) : c'est contraire à l'exigence « indicateurs calculés à partir des données réelles » et c'est à corriger en premier.
4. Les rôles existent mais ne correspondent pas aux quatre rôles demandés, et un Admin peut se promouvoir Super Admin.
5. Les schémas partent en production par `prisma db push`, sans historique de migrations ni sauvegarde documentée : risque réel dès que l'on ajoute les modèles financiers.

---

## 1. Inventaire fonctionnel réel

### 1.1 Pages (`crm/src/app`)

| Zone | Route | Fichier | Contenu réel |
|---|---|---|---|
| Accueil | `/dashboard` | `(app)/dashboard/page.tsx` | 4 KPI (prospects 30 j, opportunités actives, appels, RDV), graphiques, activité récente |
| Tâches | `/tasks` | `(app)/tasks/page.tsx` | liste, création, clôture |
| Agenda | `/calendar` | `(app)/calendar/page.tsx`, `components/calendar/company-calendar.tsx` | **vue semaine uniquement**, lit Google Agenda |
| Prospects | `/leads`, `/leads/[id]`, `/leads/new`, `/leads/import` | `(app)/leads/**` | cartes paginées (24/page), filtres, fiche avec chronologie, import CSV/XLSX |
| Entreprises | `/companies`, `/companies/[id]`, `/companies/new` | `(app)/companies/**` | fiches société, Pappers |
| Pipeline | `/pipeline` | `(app)/pipeline/page.tsx`, `components/pipeline/kanban.tsx` | kanban glisser-déposer sur `Deal` |
| Chantiers | `/interventions`, `/interventions/[id]` | `(app)/interventions/**` | liste par jour, à planifier, à facturer, formulaire |
| Équipes | `/team` | `(app)/team/page.tsx` | profils pilotes / prestataires |
| Terrain | `/mes-chantiers`, `/mes-chantiers/[id]` | `(field)/**` | espace mobile sans montants |
| Appels | `/calls` | `(app)/calls/page.tsx` | journal d'appels, transcriptions |
| Campagnes | `/sequences`, `/sequences/[id]`, `/sequences/new` (+ `/campaigns*` qui renvoient) | `(app)/sequences/**` | séquences email, aperçu, test, validation |
| Boîte de réception | `/inbox` | `(app)/inbox/page.tsx` | messages IMAP, brouillons IA, signaux de délivrabilité |
| Boîtes mail | `/settings/outreach` | `(app)/settings/outreach/page.tsx` | SMTP/IMAP, quotas, préchauffage |
| Analyses | `/analytics` | `(app)/analytics/page.tsx` | agrégats sur prospects, opportunités, appels, campagnes |
| Admin | `/admin/users`, `/admin/audit`, `/settings`, `/settings/integrations` | `(app)/admin/**`, `(app)/settings/**` | utilisateurs, journal (200 dernières lignes), état des intégrations |
| Connexion | `/login` | `app/login/**` | identifiants + mot de passe |

### 1.2 Routes d'API (65 fichiers `route.ts`)

Regroupement par domaine, avec le contrôle d'accès constaté :

- **Prospects** : `api/leads` (GET, POST), `leads/[id]` (GET, PATCH, DELETE), `leads/[id]/{status,contact,property,pipeline,linkedin,follow-ups,activities,adjacent}`, `leads/{search,facets,import,linkedin-export}`. Contrôle `can(...)` partout, sauf `leads/[id]/activities` et `leads/facets` (session seule).
- **Entreprises** : `api/companies` (GET, POST), `companies/search`, `companies/[id]/adjacent`.
- **Pipeline** : `api/deals` (POST), `deals/[id]` (PATCH, DELETE), `deals/[id]/stage`.
- **Chantiers** : `api/interventions` (GET, POST), `interventions/[id]` (PATCH, DELETE), `my/interventions/[id]` (PATCH terrain), `team`, `team/[id]`, `team/assignable`.
- **Agenda** : `api/appointments`, `appointments/[id]`, `google/{connect,callback,calendar}`.
- **Emails** : `api/outreach/accounts` (+ `[id]`, `check`, `send-test`), `api/inbox/{sync,ingest,analyze}`, `inbox/[id]` (+ `draft`, `reply`, `convert`), `api/attachments/[id]`, `api/email-open/[token]` (pixel de suivi).
- **Campagnes** : `api/sequences` (+ `[id]`, `approve`, `preview`, `test`, `enroll`, `candidates`, `run`), `sequences/generate` (IA), `sequences/run` et `sequences/warmup` (déclencheur externe), `api/campaigns` (ancien modèle).
- **Entrées externes** : `api/inbound/devis` (site, secret partagé comparé en temps constant, `inbound/devis/route.ts:13-18`), `api/dialer/webhook` (HMAC), `api/dialer/batches`.
- **Admin** : `api/users`, `users/[id]`, `api/admin/{wipe,backfill-companies,backfill-naf-sectors}`, `api/notifications`, `api/tasks`, `tasks/[id]`, `api/calls`, `api/health`.

### 1.3 Modèles de données (`crm/prisma/schema.prisma`, 921 lignes, 24 modèles)

- Authentification : `User`, `Account`, `Session`, `VerificationToken`.
- Commercial : `Lead` (porte aussi le bien à traiter : surface, matériau, hauteur, `quoteRef`), `Company`, `Deal`, `Activity`, `Call`, `Task`, `Appointment`.
- Emails : `OutreachAccount`, `InboxMessage`, `MailAttachment` (contenu en `Bytes` dans PostgreSQL), `LeadFollowUp`, `Sequence`, `SequenceEnrollment`, `OutreachMessage`, `WarmupMessage`, `Campaign`, `CampaignMember` (ancien modèle).
- Terrain : `Intervention` (statuts `TO_SCHEDULE` … `PAID`, `amountHt`, `vatRate`, `invoiceRef`, zone de vol, autorisation, produits, note météo, liens photos, compte rendu).
- Technique : `AuditLog`, `IntegrationState`, `SchedulerLease`.

**Absents du schéma** : devis, lignes de devis, facture, paiement, dépense, document, appareil/drone, maintenance, évaluation des risques, modèle d'email, journal d'envoi transactionnel, règle d'automatisation, exécution d'automatisation, consentement, usage IA, contenu de site, paramètres d'entreprise.

### 1.4 Rôles et permissions

- Six rôles : `SUPER_ADMIN`, `ADMIN`, `SALES`, `OPERATOR`, `VIEW_ONLY`, `FIELD` (`schema.prisma:17-24`).
- `crm/src/middleware.ts` : chemins publics ligne 4 ; le rôle `FIELD` est confiné à `/mes-chantiers`, `/api/my`, `/logout` (lignes 6 et 20-25). **Le middleware ne filtre rien d'autre par rôle** : pour les cinq autres rôles, tout repose sur les contrôles `can()` placés dans chaque page et chaque route.
- Matrice dans `crm/src/lib/permissions.ts:10-64` : 32 permissions codées en dur, non modifiables depuis l'interface.
- Portée « mes prospects » pour `SALES` appliquée route par route (ex. `api/leads/route.ts`, `leads/[id]/contact`).
- Incohérence : les menus Campagnes, Boîte de réception et Boîtes mail sont conditionnés à `call.log` (`components/layout/sidebar.tsx:50-52`), une permission d'appel.

### 1.5 Planificateur

- `crm/src/instrumentation-node.ts:4` : démarre en production sauf `OUTREACH_SCHEDULER=off`.
- `crm/src/lib/scheduler.ts` : `setInterval` de 10 min dans le processus web (lignes 12, 63-69), verrou en base `SchedulerLease` de 25 min (lignes 14-18), étapes isolées (lignes 39-50) : boîtes de réception, demandes par email, demandes du site (Google Sheet), revalorisation des opportunités, archivage Drive, LinkedIn, préchauffage, relances planifiées, campagnes.
- Pas de file de tâches, pas de reprise sur erreur au-delà du cycle suivant, résultat du dernier cycle seulement (`lastResult`), pas d'historique.

### 1.6 Emails

- **Boîtes** : SMTP + IMAP par boîte (`OutreachAccount`), mots de passe chiffrés AES-256-GCM (`lib/mailbox.ts:41-54`), clé dérivée de `OUTREACH_ENCRYPTION_KEY` ou, à défaut, de `AUTH_SECRET`. Deux natures : `OUTREACH` (prospection à froid) et `TEAM` (relation client).
- **Séquences** : étapes en JSON, validation obligatoire par empreinte (test envoyé puis approbation, `api/sequences/[id]/test` et `approve`), quotas journaliers, plages horaires, rotation de boîtes, arrêt sur réponse, détection de désinscription par mots-clés (`lib/outreach.ts:101`) et étiquette `optout-email` (`lib/outreach.ts:82`, respectée en `lib/sequences.ts:118-121`).
- **Préchauffage** : échanges automatiques entre boîtes connectées (`lib/warmup.ts`, `lib/warmup-plan.ts`, `lib/warmup-content.ts`), marquage lu / important côté IMAP (`lib/imap.ts:184`).
- **Suivi d'ouverture** : pixel signé (`api/email-open/[token]/route.ts`), distinction ouverture humaine / automatique.
- **Relances individuelles** : `LeadFollowUp`, rédigées par l'IA, relues, envoyées à l'heure choisie (`lib/lead-followups.ts`).
- **Ce qui manque** : aucun email transactionnel (confirmation au prospect, notification à l'entreprise, envoi de devis, rappel d'intervention, demande d'avis), aucun modèle HTML, aucun journal d'envoi transactionnel. À la réception d'une demande du site, le CRM crée fiche, tâche et activité (`lib/lead-ingest.ts:206-287`) mais **n'envoie aucun email**. Côté site, `src/app/api/devis/route.ts` référence Resend (`.env.example` racine : `RESEND_API_KEY`, `LEAD_FROM_EMAIL`, `LEAD_TO_EMAIL`) : ce périmètre relève de l'équipe site.

### 1.7 IA (`crm/src/lib/ai.ts`)

- Client minimal de l'API Messages d'Anthropic, sans SDK, sorties structurées par schéma JSON (lignes 51-115), raccourcissement automatique du contexte si trop long (lignes 84-90), relance si réponse tronquée (lignes 92-95).
- Modèle par défaut `claude-opus-5` (ligne 3), surcharges par `ANTHROPIC_MODEL`, `ANTHROPIC_MODEL_FAST`, `ANTHROPIC_MODEL_PROGRAM`.
- Usages : extraction de contact et de besoin sur les demandes entrantes (`lib/lead-ingest.ts:84`, `:110`, `:460`), brouillon de réponse email (`lib/mail-agent.ts`), relance individuelle (`lib/lead-followups.ts:37`), génération de campagne (`api/sequences/generate/route.ts:23`), messages LinkedIn (`api/leads/linkedin-export/route.ts`).
- Règles métier injectées dans chaque requête via `businessContext()` (`lib/business.ts`).
- Validation humaine : les brouillons ne partent jamais seuls (`lib/mail-agent.ts:6-10`).
- **Quotas et coûts : rien.** `claudeJson` renvoie bien `usage` (lignes 107-114) mais un seul appelant l'enregistre, dans le journal d'audit (`api/sequences/generate/route.ts:37`). Aucun plafond, aucun compteur, aucun écran.

### 1.8 Intégrations

Site vitrine (`/api/inbound/devis` + relecture d'un Google Sheet), dialer (HMAC, `lib/dialer-link.ts`), Google Agenda / Meet / Drive (`lib/google.ts`, `lib/drive-archive.ts`), Pappers (`lib/pappers.ts`), géocodage (`lib/geo.ts`), recherche LinkedIn par Google CSE (`lib/linkedin.ts`), Anthropic. État affiché dans `/settings/integrations` à partir de la présence des variables d'environnement.

### 1.9 Dialer (`dialer/`)

- Express 4 + Twilio Voice : 3 appels simultanés, détection de répondeur, qualification en 5 touches (`dialer/lib/engine.js`, 501 lignes).
- Stockage en **fichiers JSON et CSV sur disque** (`dialer/lib/store.js:79-83`), donc dépendant d'un volume Railway monté sur `/data` (`dialer/LISEZ-MOI.md:130`).
- Lien CRM : réception de lots `POST /api/crm/batches` (`dialer/server.js:101`), retour des appels vers `crm/api/dialer/webhook`.
- Exports : `/api/export.csv`, `/api/journal.csv`, `/api/sauvegarde.json` (`dialer/server.js:243-253`).
- Tests : `dialer/test/simulation.js` (non lancés dans cet audit, hors demande).

---

## 2. Résultats exacts des vérifications

Environnement : Node v22.23.5, bac à sable avec réseau filtré.

| Commande | Résultat |
|---|---|
| `npm install --legacy-peer-deps` | **Échec, code 1.** Les 479 paquets sont installés, mais le script `postinstall` (`prisma generate`) échoue : `Failed to fetch sha256 checksum at https://binaries.prisma.sh/.../schema-engine.sha256 - 403 Forbidden`. Cause : l'hôte `binaries.prisma.sh` est bloqué par le proxy du bac à sable. Ce n'est pas un défaut du dépôt. |
| `DATABASE_URL=… npx prisma generate` | **Échec**, même cause (moteurs Prisma non téléchargeables). |
| Contournement utilisé | Génération du client sans moteur : `prisma generate --no-engine`, avec deux moteurs factices locaux déclarés par `PRISMA_QUERY_ENGINE_LIBRARY` et `PRISMA_SCHEMA_ENGINE_BINARY` (fichiers dans `/tmp`, hors dépôt). Résultat : `✔ Generated Prisma Client (v5.22.0, engine=none)`. Les types sont complets ; aucune requête réelle en base n'est possible ici. |
| `npx tsc --noEmit --incremental false` | **Succès, code 0, aucune erreur** (après le contournement ; sans client généré, 348 erreurs, toutes dues à l'absence des types Prisma). |
| `npm test` | **37 tests, 37 réussis, 0 échec**, 2,3 s (après le contournement ; sans client généré : 31 réussis, 6 en échec avec `@prisma/client did not initialize yet`). |
| `npx next build` | **Échec** : `Failed to fetch 'Inter' / 'Plus Jakarta Sans' from Google Fonts` (`crm/src/app/layout.tsx:2`). Cause réseau du bac à sable. À noter : toute compilation du CRM dépend de l'accès à Google Fonts ; le site vitrine vient de passer aux polices locales (commit `2aa2030`), le CRM non. |
| `npx next lint` | **Inexploitable** : pas de configuration ESLint dans `crm/`, Next remonte à celle de la racine et échoue (`Failed to patch ESLint`). Le lint du CRM n'est donc pas vérifié aujourd'hui. |
| `npm audit --omit=dev` | **18 vulnérabilités : 4 critiques, 6 élevées, 7 modérées, 1 faible.** Dont `xlsx` (élevée, sans correctif sur npm), `zod` (élevée, correctif en version majeure), `googleapis` (via `uuid`). |

Limites : aucun test n'interroge une vraie base ; les 37 tests couvrent des fonctions pures (quotas, plages horaires, chiffrement, signatures HMAC, validation). Aucun test d'interface, aucun test de route d'API, aucun test de permissions.

---

## 3. Tableau d'écarts avec le cahier des charges

Légende : **fait** / **partiel** / **absent**.

### 3.1 Dashboard (PARTIE 9)

| Exigence | État | Constat |
|---|---|---|
| CA, CA mensuel | **partiel** | Seule la somme des opportunités gagnées sur 30 jours glissants existe (`lib/stats.ts:52-55`, `:132`), datée par `updatedAt` et non par date de signature ou de facture. Ce n'est pas un chiffre d'affaires. |
| Prospects | **fait** | `lib/stats.ts:49` |
| Devis, devis acceptés | **absent** | Pas d'objet devis. |
| Taux de transformation | **partiel** | Calculé dans `/analytics` (gagnées / prospects, `analytics/page.tsx`), absent du dashboard. |
| Interventions | **absent** du dashboard | Présent seulement sur `/interventions`. |
| Clients, panier moyen | **absent** | |
| Sources de prospects | **partiel** | Dans `/analytics` uniquement. |
| Évolution commerciale | **partiel, données faussées** | Voir ci-dessous. |
| « Tous calculés sur données réelles » | **non respecté** | (a) `lib/stats.ts:141` : un jour sans prospect reçoit une valeur **aléatoire** (`Math.random() * 8`). (b) `lib/stats.ts:145-146` : les courbes « rendez-vous » et « opportunités » sont **déduites par coefficient** du nombre de prospects, pas lues en base. (c) `dashboard/page.tsx:28` : si la requête échoue, la page affiche `getDemoStats()` (`lib/demo-stats.ts`), soit 4 872 prospects, 412 000 € gagnés et des spécialités médicales (« Cardiology », « Dentistry ») héritées de l'ancien CRM. (d) `lib/stats.ts:174-176` avale toute erreur, donc une panne de base se présente comme un jeu de démonstration. |

### 3.2 CRM

| Exigence | État | Fichier |
|---|---|---|
| Fiches prospects, coordonnées, statuts, origine, notes | **fait** | `(app)/leads/[id]/page.tsx`, `schema.prisma:162-240` |
| Fiches clients distinctes | **partiel** | Un client est un `Lead` au statut `WON` ; pas de vue ni de fiche client propre. |
| Historique | **fait** | `Activity`, chronologie de la fiche |
| Relances | **fait** | `LeadFollowUp`, `Task`, `nextFollowUpAt` |
| Documents | **absent** | Seules les pièces jointes reçues par email existent (`MailAttachment`). |
| Photos | **partiel** | Un lien externe (`Lead.photosUrl`), aucun stockage. |
| Historique des devis | **absent** | `Deal.quoteNumber` et `Deal.quoteSentAt` existent au schéma (`:309-310`) mais **aucune route ni aucun écran ne les écrit** ; ils ne sont que lus (`leads/[id]/page.tsx:408`). Conséquence : la branche « devis envoyé » de `lib/deal-sync.ts:87` ne peut jamais se déclencher. |
| Vue Kanban | **fait** (sur les opportunités) | `components/pipeline/kanban.tsx` |
| Vue tableau | **partiel** | `/leads` est une grille de cartes paginée, pas un tableau à colonnes. |
| Filtres, recherche | **fait** | `components/leads/leads-filters.tsx`, `api/leads/search` |
| Tri | **absent** | Ordre fixe `updatedAt desc` (`leads/page.tsx:140`). |
| Actions groupées | **absent** | Aucune sélection multiple sur les prospects ; seule l'inscription à une campagne est groupée. |

### 3.3 Devis

| Exigence | État |
|---|---|
| Création, modification, numérotation, prestations, quantités, prix, remises, conditions | **absent** |
| PDF | **absent** (`pdf-lib`, `@pdf-lib/fontkit` et `dejavu-fonts-ttf` sont déclarés dans `package.json` mais importés nulle part) |
| Envoi email, suivi, acceptation, refus, archivage | **absent** |
| Transformation du devis accepté en intervention | **absent** ; c'est l'inverse qui existe : créer un chantier passe l'opportunité à « Signé » (`lib/interventions.ts:68-76`). |

Le libellé de menu « Devis (pipeline) » (`sidebar.tsx:45`) désigne le kanban des opportunités, pas des devis.

### 3.4 Planning

| Exigence | État | Fichier |
|---|---|---|
| Vue hebdomadaire | **fait** | `components/calendar/company-calendar.tsx:62-68` |
| Calendrier mensuel, vue journalière | **absent** | |
| Interventions, adresses, clients, statuts | **partiel** | L'agenda lit Google Agenda ; il dépend donc d'un compte Google connecté. La liste par jour de `/interventions` lit la base. |
| Notifications | **partiel** | Invitations Google Agenda (`lib/interventions.ts:119-121`). Les champs `reminder24hSentAt` / `reminder30mSentAt` (`schema.prisma:569-570`) ne sont utilisés par aucun code. |

### 3.5 Interventions

| Exigence | État | Fichier |
|---|---|---|
| Client, adresse, prestation | **fait** | `schema.prisma:877-921`, `components/interventions/intervention-form.tsx` |
| Informations techniques, préparation | **fait** (champs libres) | `flightZone`, `authorization`, `products`, `weatherNote` |
| Compte rendu | **fait** | `fieldReport`, `components/field/field-actions.tsx` |
| Photos | **partiel** | Deux liens externes, aucun téléversement. |
| Conditions d'accès | **partiel** | Champ sur le prospect (`Lead.access`), pas sur le chantier. |
| Checklist | **absent** | |
| Historique | **partiel** | Entrées `Activity` sur le prospect ; pas de journal propre au chantier. |

### 3.6 Clients

Historique et notes : **partiel** (via la fiche prospect). Anciennes prestations : **partiel** (`Lead.interventions`). Devis, factures, documents : **absent**.

### 3.7 Finances

| Exigence | État | Constat |
|---|---|---|
| CA | **partiel** | Valeur des opportunités gagnées, saisie à la main ou estimée. |
| Devis acceptés | **absent** | |
| Factures | **absent** | Un champ texte `Intervention.invoiceRef` et un statut `INVOICED`. Pas de numérotation, pas de lignes, pas de PDF. |
| Encaissements | **absent** | Un statut `PAID`, sans montant, date ni moyen de paiement. |
| Dépenses, charges, rentabilité | **absent** | |
| Export CSV | **absent** | Les boutons sont désactivés (`settings/page.tsx:199-202`). Le seul export est le CSV LinkedIn. |
| Ne pas confondre devis / facture / encaissé | **non respecté** | `Deal.value` (estimation), `Intervention.amountHt` (montant du chantier) et le statut `PAID` ne sont pas trois objets distincts. Le KPI « Factures en attente » (`interventions/page.tsx:49`) additionne des `amountHt` de chantiers, pas des factures. |

### 3.8 Gestion documentaire

**Absent** en totalité (entreprise, assurances, documents de drones, entretien, maintenance, contrôles, documents d'intervention). Aucun stockage de fichiers n'est configuré ; les seules données binaires sont les pièces jointes d'emails, en base (`schema.prisma:727-738`).

### 3.9 Gestion des contenus (CMS)

**Absent.** Le CRM n'a aucun lien d'écriture vers le site ; le contenu du site est dans le code (`src/config/site.ts`).

### 3.10 Utilisateurs et permissions

| Exigence | État | Constat |
|---|---|---|
| Administrateur | **fait** | `SUPER_ADMIN`, `ADMIN` |
| Gestionnaire | **absent** | Pas de rôle intermédiaire (finances, planning, sans administration). |
| Commercial | **fait** | `SALES` |
| Opérateur | **partiel** | `OPERATOR` (accès CRM) et `FIELD` (terrain seul) ; à clarifier. |
| Permissions granulaires | **partiel** | Granulaires dans le code (`permissions.ts`), non réglables par utilisateur ni depuis l'interface. |
| Accès limité aux fonctions autorisées | **partiel** | Plusieurs routes ne vérifient que la session : `api/attachments/[id]` (tout utilisateur connecté télécharge toute pièce jointe), `api/inbox/[id]/convert`, `api/inbox/ingest`, `api/leads/[id]/activities`, `api/notifications`, `api/companies/search`. Hors rôle `FIELD` (bloqué par le middleware), un compte `VIEW_ONLY` peut donc écrire une activité ou lancer une ingestion. |

Trois défauts à corriger :
- `api/users/[id]/route.ts:22` : un `ADMIN` peut attribuer n'importe quel rôle, y compris `SUPER_ADMIN`, sans contrôle.
- `api/users/[id]/route.ts:38` : le journal d'audit reçoit `metadata: data`, donc **l'empreinte du mot de passe** quand il est changé (`:28`).
- `lib/auth.ts:72-85` : le rôle est figé dans le jeton à la connexion ; un compte désactivé ou rétrogradé garde ses droits jusqu'à expiration de la session.

### 3.11 Paramètres

| Exigence | État |
|---|---|
| Intégrations | **fait** en lecture (`settings/integrations/page.tsx`) |
| Tarifs | **partiel** : variables d'environnement seulement (`lib/deal-value.ts:30-37`), non modifiables sans redéploiement |
| Coordonnées, email, téléphone, SIRET, informations légales, services, zones | **absent** (codés dans `lib/business.ts`) |
| Notifications | **factice** : interrupteurs sans enregistrement (`settings/page.tsx:224-234`) |
| Sécurité | **factice** : « 2FA obligatoire », « Rate limiting renforcé », « Journal d'audit » sont des interrupteurs sans effet (`settings/page.tsx:178-190`) ; changement de mot de passe désactivé (`:90-96`) |

### 3.12 Centre d'emails transactionnels (PARTIE 10)

| Exigence | État |
|---|---|
| Notification à l'entreprise, confirmation au prospect, récapitulatif | **absent** côté CRM (à vérifier côté site, `src/app/api/devis/route.ts`) |
| Identifiant de dossier | **fait** : `Lead.quoteRef` unique (`schema.prisma:192`) |
| Modèles, historique des envois, statuts, erreurs, journal d'événements | **absent** pour le transactionnel. Existe pour la prospection (`OutreachMessage` avec statuts, erreurs, rebonds). |
| 10 modèles HTML | **absent** |
| MX / SPF / DKIM / DMARC | **partiel** : contrôles par boîte (`lib/mailbox-checks.ts`, `lib/mailbox-insights.ts`) ; aucune documentation DNS dans `crm/` |
| API transactionnelle | **absent** dans le CRM (SMTP uniquement, `lib/outreach-providers.ts`) |
| Secrets hors du code | **fait** (`.env.example`, chiffrement des mots de passe de boîtes) |

### 3.13 Moteur d'automatisation (PARTIE 11)

| Scénario | État | Fichier |
|---|---|---|
| 1. Nouveau prospect : notification | **partiel** | Tâche + cloche interne (`api/notifications`), aucun email ni SMS |
| 2. Demande reçue : confirmation email | **absent** côté CRM | |
| 3. Sans réponse : tâche de rappel | **partiel** | Tâche à 24 h créée à l'entrée (`lead-ingest.ts:267-275`), pas de détection d'absence de réponse |
| 4. Devis envoyé : suivi | **absent** | |
| 5. Devis accepté : préparation | **absent** | |
| 6. Intervention programmée : confirmation | **partiel** | Invitation Google Agenda à l'équipe, rien au client |
| 7. Avant intervention : rappel | **absent** | |
| 8. Terminée : demande d'avis | **partiel** | Tâche interne à J+3 (`interventions.ts:56`), pas d'envoi |
| 9. Ancien client : relance | **partiel** | Date de relance à environ 700 jours (`interventions.ts:57`), sans action liée |
| 10. Perdu : classement et analyse | **partiel** | Statut `LOST`, champ `lostReason` jamais écrit |
| Déclencheurs / conditions / actions | **absent** | Tout est codé en dur dans `lead-ingest.ts`, `interventions.ts`, `deal-sync.ts` |
| Activation / désactivation | **absent** | Un seul interrupteur global (`OUTREACH_SCHEDULER`) |
| Historique, gestion des erreurs | **partiel** | Dernier cycle seulement (`SchedulerLease.lastResult`) |
| Anti-doublons | **fait** pour l'existant | `quoteRef` unique, rapprochement email/téléphone (`lead-ingest.ts:338-340`), réservation d'inscription (`sequences.ts:103-108`), verrou de cycle |
| Limitation des envois | **fait** pour la prospection | Quotas, plages horaires, espacement (`lib/outreach.ts`, tests) |
| Respect du consentement | **partiel** | Désinscription gérée ; **aucun enregistrement du consentement** (date, source, finalité) sur `Lead` |

### 3.14 Espace IA (PARTIE 12)

| Exigence | État |
|---|---|
| Assistant commercial (réponses, relances) | **partiel** : brouillons de réponse, relances, campagnes ; pas de résumé de prospect à la demande, pas d'aide au devis |
| Assistant marketing, opérationnel, analytique | **absent** |
| Espace IA dédié | **absent** (fonctions dispersées) |
| Données vérifiées | **fait** : `lib/business.ts`, `lib/prospect-context.ts` |
| Validation humaine avant action sensible | **fait** |
| Coûts et quotas | **absent** (voir 1.7) |

### 3.15 Conformité drone (PARTIE 15)

| Exigence | État |
|---|---|
| Gestion des appareils | **absent** : un champ texte libre `User.equipment` (`schema.prisma:47`) |
| Documents, maintenance, vérifications | **absent** |
| Historique des interventions | **fait** |
| Évaluation des risques | **absent** : deux champs libres (`flightZone`, `authorization`) |
| Conditions météo | **partiel** : champ libre `weatherNote`, statut `WEATHER_HOLD`, aucune donnée météo |
| Traçabilité | **partiel** : `AuditLog`, mais effaçable (`api/admin/wipe/route.ts:52`) |
| Validation des contraintes avant confirmation | **absent** : un chantier passe à « planifié » sans aucun contrôle |
| Règles de contenu | **fait** : interdiction de « certifié DGAC » et des biocides présentés comme écologiques (`lib/business.ts`) |

### 3.16 Critères de réussite back-office (PARTIE 21)

CRM fonctionnel : **oui**. Planning : **partiel**. Clients : **partiel**. Interventions : **oui pour l'essentiel**. Devis : **non**. Finances : **non**. Gestion du contenu : **non**. Emails transactionnels : **non**. Automatisations : **partiel, non paramétrable**. Analytics : **partiel, avec données faussées sur le dashboard**. Sauvegardes : **non documentées**.

---

## 4. Qualité de l'architecture

### 4.1 Points solides

- TypeScript strict, compilation propre, validation Zod sur les routes récentes (`lib/api-helpers.ts`, `lib/interventions.ts:10-26`).
- Secrets hors du dépôt, comptes créés par variables d'environnement (`prisma/seed.ts`), mots de passe de boîtes chiffrés.
- Entrées externes authentifiées (secret en temps constant, HMAC horodaté pour le dialer).
- Verrou de planificateur en base, étapes isolées, idempotence des demandes du site.
- Règles métier centralisées et transmises à l'IA.

### 4.2 Dépendances

| Paquet | Constat | Action |
|---|---|---|
| `react` / `react-dom` `19.0.0-rc-66855b96-20241106` | Version candidate de novembre 2024, alors que React 19 stable existe ; types en `@types/react ^18.3.12` (décalage types / exécution). C'est la raison du `legacy-peer-deps=true` de `.npmrc`, qui masque tout conflit futur. | Passer à React 19 stable et `@types/react` 19. |
| `next-auth` `5.0.0-beta.25` | Version bêta figée. | Geler et couvrir par des tests de connexion, ou suivre les bêtas. |
| `xlsx` `^0.18.5` | Vulnérabilités élevées sans correctif sur npm (pollution de prototype, déni de service). Utilisé côté navigateur seulement (`leads/import/import-client.tsx`), sur des fichiers choisis par l'utilisateur : risque limité mais réel. | Remplacer (`exceljs`) ou n'accepter que le CSV. |
| `zod` `^3.23.8` | Avis de sécurité élevé remonté par `npm audit` (épuisement mémoire sur collections surdimensionnées). | Borner les tailles (déjà fait en partie) et planifier la montée de version. |
| Paquets déclarés, jamais importés | `pdf-lib`, `@pdf-lib/fontkit`, `dejavu-fonts-ttf`, `jszip`, `cmdk`, `@radix-ui/react-toast`, `react-hook-form`, `@hookform/resolvers`, `date-fns`. Héritage de l'ancien CRM. | Retirer, sauf `pdf-lib` + `fontkit` + `dejavu` à garder pour les PDF de devis. |
| `prisma`, `tsx` en `dependencies` | Nécessaire au démarrage actuel (`db push` et seed au lancement). | À revoir avec le passage aux migrations. |
| `googleapis` 144 | Très lourd, vulnérabilité transitive (`uuid`). | Remplacer par des appels REST ciblés à terme. |

### 4.3 Migrations et base

- **Aucun dossier `prisma/migrations`.** La production est synchronisée par `prisma db push` à chaque démarrage (`crm/railway.json:8`, `crm/scripts/db-sync.mjs`). Le script refuse les changements destructifs, ce qui est prudent, mais : pas d'historique, pas de retour arrière, pas de migration de données possible, et un renommage de colonne bloque le déploiement.
- Avant d'ajouter devis et factures, il faut créer une migration de référence (`prisma migrate diff` puis `migrate resolve --applied`) et passer à `prisma migrate deploy`.
- Montants en `Int` euros (`Deal.value`, `Intervention.amountHt`), TVA en `Float` : insuffisant pour de la facturation (centimes, arrondis). Prévoir des centimes entiers ou `Decimal`.
- Statuts en `String` libre sur plusieurs modèles (`Sequence.status`, `OutreachMessage.status`, `LeadFollowUp.status`) alors que d'autres sont des `enum` : incohérent.
- `Lead` garde des colonnes de l'ancien métier (`hospital`, `specialty`, `staffCount`) ; `leads/page.tsx:66-76` lance encore un rattrapage « hospital » à chaque affichage de la liste.
- Deux systèmes de campagnes cohabitent (`Campaign`/`CampaignMember` et `Sequence`) ; le dashboard lit l'ancien (`stats.ts:72`, `:115`).
- Pièces jointes stockées en base (`Bytes`) : acceptable à petit volume, à sortir vers un stockage objet avant la gestion documentaire.

### 4.4 Sauvegardes

- Rien dans `crm/` (ni script, ni documentation, ni procédure de restauration). Le critère « Sauvegardes » de la PARTIE 21 n'est pas rempli.
- Le dialer stocke tout sur un volume disque ; une sauvegarde manuelle existe (`/api/sauvegarde.json`).
- `api/admin/wipe/route.ts` efface prospects, entreprises, opportunités, appels, tâches **et le journal d'audit** (`:52`), sur simple envoi de `{confirm:"WIPE"}` par un Super Admin. Il n'efface ni chantiers, ni emails, ni séquences : état incohérent après usage. À retirer ou à verrouiller par variable d'environnement.

### 4.5 Points à risque

1. **Chiffres inventés sur le dashboard** (3.1).
2. **Élévation de privilège Admin → Super Admin** et **empreinte de mot de passe dans le journal** (3.10).
3. **Routes sans contrôle de permission** (3.10).
4. **Aucune limitation de débit** sur la connexion ni sur les routes publiques ; aucun en-tête de sécurité dans `crm/next.config.js`. L'interrupteur « Rate limiting renforcé » de l'écran Paramètres ne correspond à aucun code.
5. **Jetons Google en clair** en base (`User.googleRefreshToken`, `schema.prisma:51-52`), alors que les mots de passe de boîtes sont chiffrés.
6. **Clé de chiffrement dérivée de `AUTH_SECRET` par défaut** (`mailbox.ts:42`) : changer `AUTH_SECRET` rend toutes les boîtes illisibles.
7. **Planificateur dans le processus web** : un redémarrage interrompt un cycle ; avec deux instances, le verrou protège, mais un cycle long (IA) bloque les suivants jusqu'à 25 min.
8. **Prospection à froid et préchauffage** : le préchauffage simule des échanges et manipule les drapeaux IMAP pour améliorer la réputation d'envoi. Vers des particuliers, la prospection par email exige un consentement préalable ; le CRM n'en garde aucune trace. À cadrer juridiquement avant tout envoi B2C.
9. **Erreurs avalées** : `stats.ts:174`, `analytics/page.tsx` (`catch {}`), `audit.ts:20`. Une panne se voit mal.
10. **Build dépendant de Google Fonts** (`app/layout.tsx:2`).
11. **Restes de l'ancien produit** visibles : page de connexion en anglais (« Enterprise security », `login/page.tsx:41`), « Acquisition desk » (`dashboard/page.tsx:41`), domaines d'images sans rapport (`next.config.js:9-11`).
12. `crm/.env.example:17` annonce le rôle `VIEWER`, le seed n'accepte que `VIEW_ONLY` (`prisma/seed.ts:26`) : un compte ainsi déclaré est ignoré sans message.
13. Aucun fichier ESLint dans `crm/` : le lint ne tourne pas.

---

## 5. Proposition priorisée : 10 chantiers

Effort : S = 1 à 3 jours, M = 1 à 2 semaines, L = 3 semaines ou plus (un développeur).

### 1. Assainir l'existant — effort S
- Retirer les valeurs aléatoires et les courbes dérivées (`stats.ts:141-146`), supprimer `demo-stats.ts`, afficher une erreur explicite si la base ne répond pas.
- Corriger l'élévation de rôle, retirer l'empreinte du journal, ajouter `can()` aux six routes ouvertes, relire rôle et `isActive` à chaque requête.
- Limitation de débit sur `/login` et les routes publiques, en-têtes de sécurité, polices locales, ESLint propre au CRM, retrait des paquets inutilisés, React 19 stable.
- Modèles : aucun. Risque : faible. **Préalable à tout le reste.**

### 2. Migrations versionnées et sauvegardes — effort S
- Migration de référence, `prisma migrate deploy` au démarrage, sauvegarde quotidienne `pg_dump` vers un stockage externe, procédure de restauration testée et écrite.
- Modèles : aucun. Risque : moyen (bascule sur la base de production : à répéter d'abord sur une copie).

### 3. Devis — effort L
- Création depuis une opportunité, lignes, remises, TVA 10 / 20 % par ligne, numérotation continue, PDF (`pdf-lib`, déjà déclaré), envoi par email, lien public d'acceptation ou de refus signé, archivage, transformation en intervention.
- Modèles : `Quote` (numéro unique, statut `DRAFT/SENT/ACCEPTED/REFUSED/EXPIRED/ARCHIVED`, totaux en centimes, conditions, validité, jeton public, `leadId`, `dealId`), `QuoteLine` (désignation, quantité, unité, prix unitaire, remise, taux de TVA, ordre), `ServiceCatalogItem` (prestations et prix de référence), `NumberSequence` (compteur par type et par année).
- Risques : mentions obligatoires d'un devis à faire valider par un professionnel ; grille tarifaire non arrêtée (`AGENTS.md` : « grid pending a competitor study ») ; conditions de la TVA à 10 % à justifier (attestation client).

### 4. Factures, encaissements, dépenses, export — effort L
- Facture issue d'un devis accepté ou d'une intervention, acomptes, avoirs, encaissements partiels, dépenses par catégorie, rentabilité par chantier, export CSV, écran Finances séparant strictement devis signés / facturé / encaissé.
- Modèles : `Invoice` (numéro unique sans trou, type facture / acompte / avoir, statut, échéance, totaux en centimes, `quoteId`, `interventionId`), `InvoiceLine`, `Payment` (montant, date, moyen, référence), `Expense` (catégorie, montant HT / TVA, justificatif, `interventionId` facultatif).
- Risques : **élevés**. Numérotation chronologique continue et inaltérabilité sont des obligations légales ; la **facturation électronique obligatoire** se met en place en France à partir de septembre 2026 (réception pour toutes les entreprises, émission échelonnée selon la taille), ce qui impose de passer par une plateforme agréée. **Recommandation réaliste : émettre les factures depuis un logiciel de facturation conforme et ne garder dans le CRM que le suivi (numéro, montant, statut, encaissements) synchronisé par API ou par import.** Refaire un logiciel de facturation conforme n'est pas réaliste dans ce projet. Point à faire confirmer par l'expert-comptable.

### 5. Emails transactionnels pour contact@drone-eclat.fr — effort M
- Service d'envoi unique (API transactionnelle, avec SMTP en secours), 10 modèles HTML responsive, journal des envois avec statuts et erreurs, réception des événements du fournisseur (livré, rebond, plainte), écran « Centre d'emails », renvoi manuel.
- Modèles : `EmailTemplate` (clé, objet, corps HTML et texte, variables, actif), `EmailLog` (modèle, destinataire, entité liée, statut, identifiant fournisseur, erreur, horodatages), `EmailEvent`.
- Risques : dépend d'un accès au DNS de drone-eclat.fr (SPF, DKIM, DMARC), que personne ne doit modifier sans accord ; doublon possible avec l'envoi Resend du site (`src/app/api/devis/route.ts`) : décider qui envoie quoi. Séparer strictement ce flux de la prospection à froid (autre sous-domaine d'envoi) pour protéger la réputation de contact@.

### 6. Moteur d'automatisation — effort M
- Événements métier émis par le code existant (demande reçue, devis envoyé, accepté, intervention planifiée, J-1, terminée, perdu), règles « déclencheur + conditions + actions » (email, tâche, changement de statut), activation par règle, clé d'idempotence, plafond d'envoi par destinataire, vérification du consentement, historique d'exécution.
- Modèles : `AutomationRule`, `AutomationRun` (clé d'idempotence unique, statut, erreur, tentatives), `DomainEvent` (file en base), `Consent` (personne, finalité, source, date, retrait).
- Risques : un éditeur visuel libre de règles est disproportionné. **Réaliste : les 10 scénarios du cahier des charges livrés comme règles paramétrables (délais, modèle, actif ou non), pas un constructeur générique.** Dépend des chantiers 3 et 5.

### 7. Rôles et permissions — effort M
- Quatre rôles du cahier des charges (Administrateur, Gestionnaire, Commercial, Opérateur) en plus de l'accès terrain, matrice modifiable par l'administrateur, contrôle centralisé dans une fonction unique appelée par toutes les routes, tests automatiques de la matrice.
- Modèles : `RolePermission` (rôle, permission) ou `User.permissionOverrides` ; migration de l'enum `Role` (ajout de `MANAGER`).
- Risques : modification d'enum en production (nécessite le chantier 2) ; régression d'accès si la matrice n'est pas testée.

### 8. Documents et conformité drone — effort M
- Stockage objet (compatible S3) avec liens signés, documents par entité (entreprise, appareil, intervention, client), dates d'expiration avec alertes (assurance, contrôles), registre des appareils, carnet de maintenance, checklist de pré-vol, évaluation des risques par chantier, blocage du passage à « planifié » tant que la checklist n'est pas validée, relevé météo enregistré la veille et le jour même.
- Modèles : `Document` (type, entité liée, clé de stockage, expiration), `Aircraft` (modèle, numéro de série, identifiant d'exploitant, statut), `MaintenanceRecord`, `RiskAssessment` (zone, catégorie d'opération, autorisations, validé par, date), `ChecklistTemplate`, `ChecklistRun`, `WeatherSnapshot`.
- Risques : la liste des contrôles réglementaires doit venir du pilote licencié, pas être inventée ; le CRM peut tracer et bloquer, **il ne peut pas certifier qu'un vol est autorisé**. Fournisseur météo et de stockage à choisir.

### 9. Planning, fiche client, vraies vues de travail — effort M
- Calendrier mois / semaine / jour lisant la base (et non Google seul), fiche client regroupant devis, factures, chantiers, documents ; vue tableau des prospects avec tri, sélection multiple et actions groupées (assigner, changer le statut, exporter en CSV) ; dashboard complété (CA facturé, encaissé, devis, taux de transformation, panier moyen, sources).
- Modèles : aucun nouveau (dépend de 3 et 4 pour les indicateurs financiers).
- Risques : faibles.

### 10. Espace IA avec coûts et quotas, puis contenus du site — effort M
- Journal de chaque appel IA (modèle, jetons, coût estimé, utilisateur, fonction), plafond mensuel bloquant, écran de consommation ; regroupement des assistants (résumé de prospect, aide au devis, checklist de chantier, analyse des conversions) avec validation humaine systématique.
- Modèles : `AiUsage`, `AiBudget` ; pour les contenus : `SiteSetting`, `Faq`, `Realisation`, `ServicePage`.
- Risques : le **CMS complet** (pages, sections, images, vidéos, SEO) demandé par le cahier des charges n'est **pas réaliste dans le CRM actuel** : le site est une application distincte dont le contenu est dans le code. Réaliste : exposer depuis le CRM une API en lecture pour les contenus qui changent souvent (FAQ, réalisations, coordonnées, tarifs) et laisser le reste dans le code du site. À décider avec l'équipe site.

### Ce qui est réaliste, ce qui ne l'est pas

- **Réaliste à court terme (chantiers 1, 2, 5, 9)** : assainissement, migrations et sauvegardes, emails transactionnels, vues manquantes.
- **Réaliste mais long (chantiers 3, 6, 7, 8)** : devis, automatisations à scénarios fixes, rôles, documents et conformité. Compter plusieurs mois pour un seul développeur.
- **Non réaliste tel que demandé** : un logiciel de facturation conforme développé en interne (chantier 4 : s'appuyer sur un outil du marché) ; un CMS complet du site dans le back-office (chantier 10) ; un constructeur d'automatisations générique ; une validation réglementaire automatique des vols.
- **Ordre imposé par les dépendances** : 1 → 2 → 3 → 5 → 6, puis 4, 7, 8, 9, 10. Aucun modèle financier ne doit être ajouté avant le chantier 2.

---

## 6. Limites de cet audit

- Aucune base de données réelle : les requêtes, le planificateur, les envois et les intégrations n'ont pas été exécutés. Les constats viennent de la lecture du code et des 37 tests unitaires.
- Client Prisma généré sans moteur à cause du réseau du bac à sable ; `tsc` et les tests sont valides, le build Next n'a pas pu aboutir (polices Google).
- Le dialer a été inventorié par lecture, ses tests n'ont pas été lancés.
- Les points juridiques (facturation électronique, mentions des devis, prospection B2C, réglementation drone) sont signalés comme risques à faire valider par un professionnel ; ils ne constituent pas un avis juridique.
