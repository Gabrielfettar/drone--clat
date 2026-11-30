# Audit 02 — Site vitrine Drone Éclat face au cahier des charges

Équipe : Design, expérience, acquisition. Audit en lecture seule, aucun fichier du dépôt modifié.

- **État audité** : commit `ad2ed22` (HEAD au début de l’audit ; un commit `2aa2030` est arrivé depuis) de `/home/claude/gabrielfettar/drone--clat`. Tous les `fichier:ligne` renvoient à ce commit.
- **Attention, dépôt en mouvement** : pendant l'audit, un autre processus a modifié le dépôt en parallèle (commits et fichiers non commités postérieurs à `ad2ed22`) : domaine `drone-eclat.fr`, e-mail `contact@drone-eclat.fr`, polices locales (`src/fonts/`), puis `Estimator.tsx`, `route.ts`, `lead.ts`, `v4.css`, et de nouveaux fichiers `src/lib/attribution.ts`, `src/lib/emails.ts`, `AttributionInit.tsx`. Ces changements recoupent les constats D1, D2, D20 et les actions 1, 11, 15, 24. Je ne les ai pas audités : à revérifier contre ce rapport avant de conclure qu'un point est traité.
- **Méthode** : lecture du code, calcul des contrastes WCAG, mesure des fichiers de `public/`. Non fait : rendu dans un navigateur, Lighthouse, exécution des tests Playwright, build (`npm run build` échoue ici sur Google Fonts). Les constats de performance sont donc des lectures de code, pas des mesures.
- **Source hors dépôt** : la zone « toute l'Oise » et la préférence pour l'adresse sans `www` viennent de la mémoire utilisateur (bio @drone_eclat, novembre 2026), pas du cahier des charges.

---

## 1. Inventaire

### 1.1 Routes (42 pages, plus l’API et 4 fichiers techniques)

| Route | Fichier | Rôle | Indexation |
|---|---|---|---|
| `/` | `src/app/page.tsx` | Accueil, hero 3D, 12 sections | oui |
| `/services/[slug]/` × 3 | `src/app/services/[slug]/page.tsx` | démoussage toiture, façade, bardage (`src/content/services.ts:32,121,187`) | oui |
| `/professionnels/entretien-batiments/` | `…/page.tsx` | Offre pros | oui |
| `/realisations/` | `src/app/realisations/page.tsx` | Galerie (0 chantier réel) | oui |
| `/technologie/` | `src/app/technologie/page.tsx` | Méthode, matériel, limites | oui |
| `/zones-intervention/` | `src/app/zones-intervention/page.tsx` | Vérificateur de code postal | oui |
| `/villes/[slug]/` × 20 | `src/app/villes/[slug]/page.tsx` | Pages locales (Paris, Lille, Reims… Compiègne) | oui |
| `/a-propos/` | `src/app/a-propos/page.tsx` | Histoire, engagements, équipe | oui |
| `/contact/` | `src/app/contact/page.tsx` | Formulaire de devis | oui |
| `/journal/` + 3 articles | `src/app/journal/…`, `src/content/articles.ts:33,144,241` | Blog en dur | oui |
| `/aides-tva/`, `/fournisseurs/` | idem | TVA 10 %, SCALP / DALEP | oui |
| `/securite-reglementation/` | `…/page.tsx:15,21` | Cadre réglementaire | **noindex** (`REVIEWED = false`) |
| `/mentions-legales/`, `/confidentialite/`, `/cookies/` | idem | Légal, marqué « provisoire » | oui |
| `/credits-photos/` | `…/page.tsx:10` | Crédits | noindex |
| `/studio/` | `src/app/studio/page.tsx:5` | Outil interne de rendu des visuels 3D | noindex + bloqué robots |
| `/api/devis` | `src/app/api/devis/route.ts` | Réception des demandes | — |
| `/robots.txt`, `/sitemap.xml`, `/llms.txt`, manifest | `robots.ts`, `sitemap.ts`, `llms.txt/route.ts`, `manifest.ts` | — | — |

### 1.2 Composants

- **Layout** : `Header` (menu, sous-menu Prestations, menu mobile avec piège de focus, `Header.tsx:44-61`), `Footer` (4 colonnes + 20 liens villes), `QuickContact` (bulle flottante, bureau seulement, `v3.css:165`), `StickyCta` (barre mobile), `RevealInit`, `Analytics`.
- **Sections** : `Benefits`, `AidesTeaser`, `ProsShowcase`, `TeamBlock`, `SuppliersStrip`, `CitiesStrip` (`Sections.tsx`), `Situations`, et les éléments de mouvement `Rotator`, `Marquee`, `CountUp`, `ScrollSteps`, `NeglectSlider`, `Rail`, `ScrollHint` (`Motion.tsx`).
- **Widgets** : `Estimator`, `BeforeAfter`, `ZoneChecker`, `Gallery`, plus **deux widgets morts, jamais rendus** : `ServiceSelector.tsx` et `PrepChecklist.tsx` (aucun import dans `src/app`).
- **UI** : `PageHero`, `Breadcrumbs`, `CtaBand`, `Faq`, `Icon`, `Logo`, `JsonLd`.

### 1.3 Ce que fait réellement le hero 3D

- **Chargement** (`HeroStage.tsx`) : une image d'attente (`/hero/poster.webp` 48 Ko, version mobile 33 Ko) est préchargée et sert de LCP (`:30-31`, `:68-71`). La 3D n'est importée qu'après le premier rendu, à l'inactivité du navigateur (`:45-46`), et seulement si WebGL existe, hors mode économie de données, hors 2G, mémoire ≥ 3 Go, GPU non logiciel (`:10-26`). Sinon l'image reste : l'alternative sans WebGL existe.
- **Scène** (`HeroScene.tsx`) : tout est généré en code, aucun modèle 3D téléchargé (`:6`). Une maison, une aile en bardage, six arbres, une haie, un drone fait de boîtes et de cylindres (`:215-255`), un tuyau relié à une unité de pompage avec quatre cônes de balisage (`:257-282`), 260 gouttelettes (`:285-315`), un contour pointillé de zone (`:318-330`).
- **Chorégraphie** (`:393-475`) : cinq phases en boucle, `intro` (1,6 s) → `approach` (3,2 s) → `clean` (cinq passes en serpentin, la mousse s'efface réellement sur la texture) → `hold` (4 s) → `reset`. La caméra orbite lentement, suit légèrement le pointeur, et le défilement rapproche la caméra et accélère le nettoyage (`:369-374`, `:436`).
- **Habillage** : un HUD « ALT / PASSE / TRAITÉ % / phase » mis à jour dix fois par seconde (`HeroStage.tsx:58-64`, `:73-78`), masqué aux lecteurs d'écran.
- **Garde-fous** : rendu coupé hors écran ou onglet caché (`HeroStage.tsx:49-56`, `HeroScene.tsx:508`), résolution et ombres allégées sur mobile (`:503`, `:507`, `:481`), image figée si `prefers-reduced-motion` (`:384-388`).

### 1.4 Formulaire de devis

- **Parcours** : 3 étapes (`Estimator.tsx:13-17`) : projet (bâtiment, intervention, code postal, commune), photos et précisions (5 photos max, message, bloc replié surface / matériau / hauteur / état / accès), coordonnées et consentement.
- **Fonctions présentes** : barre de progression (`:168-176`), retour (`:273`), validation zod partagée client / serveur (`src/lib/lead.ts:17-34`), préremplissage par l'URL (`:67-73`), réduction des photos à 2000 px avant envoi (`:26-36`), note de diagnostic sans prix (`lead.ts:39-51`), écran de confirmation avec référence (`:142-154`).
- **Serveur** (`route.ts`) : limite de 5 envois par IP et 10 min (`:105-106`, `rate-limit.ts:6`), champ piège + délai minimal 4 s (`:115-118`), contrôle du type réel des images par signature (`files.ts:4-11`), 8 Mo par photo (`lead.ts:11-12`). Envoi en parallèle vers Google Sheets, Resend et le CRM ; succès si au moins un canal répond (`:86-102`). Calcule type de client et priorité (`lead.ts:53-59`).
- **Sans variables d'environnement en production, l'API répond 503** (`route.ts:101`, confirmé par `docs/pending-information.md:22`).

### 1.5 Mesure, consentement, données structurées, robots

- **Analytique** : Plausible uniquement, chargé si `NEXT_PUBLIC_PLAUSIBLE_DOMAIN` est défini (`Analytics.tsx:14,23-24`). Tout élément `data-track` envoie un événement au clic (`:16-19`). Deux événements de formulaire : `devis_start` (`Estimator.tsx:99`) et `devis_submit` (`:130`).
- **Consentement** : aucun bandeau, aucune plateforme de consentement. C'est cohérent tant que seul Plausible est en place, la page cookies le dit (`cookies/page.tsx:31`).
- **Données structurées** : `Organization` + `WebSite` sur toutes les pages (`layout.tsx:47`, `schema.ts:9-30`), `Service` (prestations et villes), `FAQPage` (`Faq.tsx:19-25`), `BreadcrumbList`, `Article`. Pas de `LocalBusiness` (`schema.ts:7`).
- **robots / sitemap / llms.txt** : présents. `NEXT_PUBLIC_NOINDEX=1` bloque tout (`robots.ts:6`).

---

## 2. Tableau d'écarts

### 2.1 Partie 4 — Direction artistique

| Exigence | État | Référence et commentaire |
|---|---|---|
| Palette noir profond / bleu électrique / bleu nuit / gris métallisé | **partiel** | Le site est clair : `color-scheme: light`, fonds blancs (`globals.css:9,25-27`). Marine `#0a1f37` et bleu `#0091eb` présents, pas de noir ni de gris métallisé. Écart de direction à arbitrer avec le client. |
| Typographie premium, hiérarchie | fait | Archivo / Instrument Sans / IBM Plex Mono (`layout.tsx:17-19`), échelle `globals.css:47-54`. |
| Design system (couleurs, espacements, rayons, ombres, boutons, formulaires, états, transitions) | **partiel** | Jetons définis `globals.css:8-80`, doc `docs/brand-guidelines.md`. Mais styles empilés par version (`components.css`, `v3.css`, `v4.css`, `pages-a.css`, `pages-b.css`) avec redéfinitions (`.est-steps` dans `components.css:303` puis `v3.css:171`), couleurs en dur dans `ZoneChecker.tsx:60-88`. |
| Éviter dégradés partout, effets lumineux excessifs | fait | Usage ponctuel (`v4.css:144`, `:26`). |
| Éviter images IA bas de gamme | à surveiller | Avants « simulés par calcul » sur photos tierces (voir D10). |

### 2.2 Partie 5 — Hero 3D

| Exigence | État | Référence |
|---|---|---|
| Modèle de drone réaliste | **partiel** | Drone en primitives (`HeroScene.tsx:215-255`), parti pris « maquette d'architecte » (`:3`). |
| Matériaux métalliques, reflets physiques | **partiel** | `metalness` sur vitrage, lance, gouttière (`:132,187,249`) mais aucune carte d'environnement dans la scène : pas de reflets. |
| Éclairage cinématographique | partiel | Soleil + hémisphère, montée de lumière à l'intro (`:414-415`, `:479-483`), ACES (`:512`). |
| Mouvements de caméra subtils | fait | `:400-411`. |
| Profondeur de champ | **absent** | Aucun post-traitement. |
| Particules discrètes | fait | `:285-315`. |
| Interactions au scroll | fait | `:369-374`, `:436`. |
| Animation d'apparition du titre | fait | `page.tsx:56-64` (`hero-in`). |
| Transition vers la section suivante | **partiel** | Bandeau défilant (`page.tsx:72`) et caméra qui recule ; pas de transition conçue. |
| Cinq états | fait | `:425-462`. |
| Version mobile optimisée | fait | `components.css:89-93`, `HeroScene.tsx:503-507`. |
| Alternative sans WebGL | fait | `HeroStage.tsx:10-26,68-71`. |
| Chargement progressif | fait | `HeroStage.tsx:30-31,45-46`. |
| Ne pas sacrifier la conversion | fait | Texte et CTA rendus côté serveur avant la 3D (`page.tsx:55-68`). |

### 2.3 Partie 6 — Pages

**Accueil (15 blocs demandés)**

| Bloc | État | Référence |
|---|---|---|
| 1 Header | fait | `Header.tsx` |
| 2 Hero 3D | fait | `page.tsx:53-70` |
| 3 Proposition de valeur | **partiel** | H1 « Un toit neuf. Sans le refaire. » (`:58-59`) : slogan. Le premier écran ne dit ni où (aucune mention Compiègne / Oise), ni pourquoi cette entreprise. |
| 4 CTA principal | fait | `:65` |
| 5 Réassurance | partiel | Chiffres (`:158-161`), fournisseurs, équipe sans nom ; rien de vérifiable (voir D9). |
| 6 Présentation des prestations | **absent** | Aucune section listant les trois prestations ; `ServiceSelector` existe mais n'est pas utilisé. |
| 7 Fonctionnement | fait | `:111-116` |
| 8 Avant / après | fait (simulé) | `:84-87` |
| 9 Galerie | **absent** | — |
| 10 Avantages concurrentiels | fait | `:94-108` |
| 11 Zone d'intervention | partiel | Rail de 20 villes (`:180-198`), pas de vérificateur. |
| 12 Témoignages réels | absent (justifié) | Aucun avis n'existe ; ne rien inventer. |
| 13 FAQ | fait | `:201-206` |
| 14 Dernier CTA | fait | `:209-218` |
| 15 Footer | fait | `Footer.tsx` |

**Pages prestations** (`services/[slug]/page.tsx`)

| Élément | État | Référence |
|---|---|---|
| Une page par prestation | fait | 3 pages |
| Introduction commerciale | fait | `:96-97` |
| Problématiques traitées | fait | `services.ts:68-107` |
| Déroulement | fait | `:138-154` |
| Avantages | fait | `:110-111` |
| Conditions d'intervention, précautions | fait | `:114-115` |
| Photos | **partiel** | Illustrations 3D uniquement (`:62-74`). |
| FAQ | fait | `:173-182` |
| CTA de devis | fait | `:86,129,218` |
| « Traitements adaptés », « prestations complémentaires » | absent | Pas de page traitement / hydrofuge (suspendu à la validation biocide, `pending-information.md:28`). |

**Autres pages**

| Page | État | Référence |
|---|---|---|
| Réalisations : portfolio avant / après, type, lieu, résultat | **partiel** | Structure prête, `projects = []` (`projects.ts:11`). |
| Réalisations : vidéos | absent | `Gallery.tsx` ne gère que des images. |
| Ne jamais inventer de réalisations | fait, avec réserves | Étiquettes présentes (`realisations/page.tsx:57-58`, `Gallery.tsx:40,55`) ; réserves en D10 et D11. |
| Notre méthode (8 étapes : contact, qualification, étude, faisabilité, proposition, préparation, intervention, contrôle) | **partiel** | Pas de page dédiée. 3 étapes à l'accueil (`page.tsx:45-47`), 4 par prestation (`services.ts:63-66`), `/technologie/`. |
| Zone : carte interactive | **partiel** | Schéma SVG fixe type radar (`ZoneChecker.tsx:57-92`), ni zoom ni clic. |
| Zone : recherche par commune | **absent** | Code postal seulement (`ZoneChecker.tsx:34`). |
| Zone : recherche par code postal, vérification | fait | `ZoneChecker.tsx:32-48,121-125` |
| Zone : informations locales | fait | `zones-intervention/page.tsx:28-51` |
| Ne pas annoncer une zone non validée | **à trancher** | 200 km annoncés partout (voir D3). |
| À propos : présentation, vision, valeurs, qualité, technologie | fait | `a-propos/page.tsx:15-42` ; équipe sans nom ni photo (`team.ts:9-21`). |
| Contact / devis | partiel | Voir 2.4. |

### 2.4 Partie 7 — Tunnel de conversion

**Règles 1 et 2**

| Règle | État | Référence |
|---|---|---|
| R1 Message compris en 5 s (activité, prestations, bénéfice, action) | **partiel** | Activité dans le sur-titre et le sous-titre (`page.tsx:56,62`), pas dans le H1 ; zone absente du premier écran. |
| R2 « Obtenir mon devis gratuit » | fait | « Mon étude gratuite », `page.tsx:65` |
| R2 « Faire étudier ma toiture » | fait dans le code, non rendu | `Sections.tsx:61` (bloc `Benefits` non compact, jamais affiché) |
| R2 « Envoyer des photos de mon bâtiment » | **absent** | Aucun CTA centré sur l'envoi de photos. |
| R2 « Être rappelé » | **absent** | — |
| R2 « Découvrir les réalisations » | partiel | Lien de menu seulement ; aucun CTA sur l'accueil. |
| R2 CTA cohérents avec la section | fait | `page.tsx:80,127,151`, préremplissage `?service=`, `?ville=`, `?batiment=`. |

**Règle 3, les 9 étapes** (réel : 3 étapes, `Estimator.tsx:13-17`)

| Étape demandée | État | Référence |
|---|---|---|
| 1 Prestation | fait | Étape 1, `:191-194` |
| 2 Type de bâtiment | fait | Étape 1, `:187-190` |
| 3 Surface estimée | **partiel** | Champ facultatif caché dans un bloc replié, `:226-233` |
| 4 Nature de la toiture / surface | **partiel** | Idem, `:234-242` |
| 5 Localisation | partiel | Code postal + commune (`:196-197`). Le champ `address` existe au schéma (`lead.ts:27`) et côté serveur (`route.ts:121`) mais **aucun champ de saisie**. |
| 6 État général | **partiel** | Bloc replié, `:234` |
| 7 Photos ou vidéos | **partiel** | Photos seulement (`:208`, `lead.ts:13`) ; vidéos refusées. |
| 8 Coordonnées | fait | `:249-259` |
| 9 Validation et récapitulatif | **partiel** | Une ligne de résumé (`:262`) ; pas de récapitulatif modifiable. |

Le regroupement en 3 étapes est un choix défendable pour la conversion ; l'écart réel porte sur les étapes 3, 4, 6 (invisibles par défaut), 5 (adresse) et 9.

**Règle 3, fonctionnalités**

| Fonction | État | Référence |
|---|---|---|
| Barre de progression | fait | `:168-176` |
| Retour | fait | `:273` |
| Sauvegarde temporaire | **absent** | État en mémoire seulement (`:58-59`) : un rechargement efface tout. |
| Validation intelligente | fait, 2 bugs | `:82-92` ; voir D5, D6. |
| Upload sécurisé | fait | `files.ts:15-29` |
| Messages d'erreur compréhensibles | fait | `lead.ts:18-33` |
| Expérience mobile | fait (non testé en rendu) | `inputMode`, `autoComplete` (`:196-197,250-252`) |

**Règle 4, données transmises au CRM**

| Donnée | État | Référence |
|---|---|---|
| Source d'acquisition | **absent** | Le référent externe n'est jamais enregistré. |
| Campagne (UTM) | **absent** | `source` = chemin de la page précédente du site, sans paramètres (`Estimator.tsx:72`). Les UTM d'arrivée sont perdus dès la deuxième page. |
| Page d'origine | fait | `:72`, `route.ts:23` |
| Prestation, localisation, coordonnées, commentaire | fait | `route.ts:21-23` |
| Surface estimée | partiel | Facultative. |
| Photos | **partiel** | Envoyées à Sheets et par e-mail, **pas au CRM** (`route.ts:53-65`, `toCrm` sans fichiers). |
| Date de demande | fait | `receivedAt`, `route.ts:41,60` |

**Règles 5 à 7**

| Règle | État | Référence |
|---|---|---|
| R5 Avis authentiques | absent (justifié) | — |
| R5 Photos réelles | **absent** | `projects.ts:11` |
| R5 Méthode, réglementation, conditions | fait | `/technologie/`, `/securite-reglementation/` (noindex) |
| R5 Assurance si justificatif | fait (affichée « à compléter ») | `mentions-legales/page.tsx:66` |
| R5 Coordonnées professionnelles | **absent** | Téléphone vide, e-mail masqué (`site.ts:17-18`). |
| R5 Ne pas fabriquer d'avis ni de statistiques | réserves | Voir D9. |
| R6 Formulaire court et progressif | fait | — |
| R6 Boutons adaptés au pouce | partiel | 48 px pour `.btn` (`globals.css:149`), mais 40 px pour `.btn--sm` et `.chip` (`globals.css:169`, `components.css:350`), 32 px pour retirer une photo (`components.css:327`). |
| R6 Confirmation immédiate | **partiel** | Écran de confirmation (`:142-154`) ; aucun e-mail d'accusé de réception au prospect (`route.ts:67-83` n'écrit qu'à l'entreprise). |
| R7 Clics devis | fait | `data-track` sur 20+ CTA ; manque `page.tsx:66`, `Footer.tsx:16`. |
| R7 Clics téléphone | partiel | `phone_click` posé sauf sur la barre mobile (`StickyCta.tsx:28`). Sans effet aujourd'hui : pas de numéro. |
| R7 Clics e-mail | **absent** | Aucun `data-track` sur les `mailto:` (`contact/page.tsx:40`, `Footer.tsx:41`). |
| R7 Début de formulaire | **partiel** | `devis_start` part à la fin de l'étape 1, pas à la première interaction (`Estimator.tsx:99`). |
| R7 Étapes complétées, abandons | **absent** | Aucun événement par étape. |
| R7 Formulaires envoyés | fait | `:130` |
| R7 Devis acceptés, conversions par source | **absent** | Dépend du CRM et de la capture de source. |
| R7 Pas de traceur avant consentement | fait | Plausible sans cookie, rien d'autre. |

### 2.5 Partie 8 — Les 10 widgets

| # | Widget | État | Référence |
|---|---|---|---|
| 01 | Simulateur de devis | **partiel** | `Estimator.tsx` : pas de prix (conforme, aucune grille validée, `contact/page.tsx:16`), notes de diagnostic (`lead.ts:39-51`). Pas d'estimation non contractuelle. |
| 02 | Comparateur avant / après | fait | `BeforeAfter.tsx` (souris, doigt, clavier `:29-36`) |
| 03 | Carte interactive | **partiel** | `ZoneChecker.tsx` : schéma fixe, code postal seulement. |
| 04 | Assistant IA | **absent** | — |
| 05 | Galerie dynamique | **partiel** | `Gallery.tsx` : filtres et visionneuse ; pas de vidéo, 6 illustrations 3D, 0 chantier. |
| 06 | FAQ intelligente | **partiel** | `Faq.tsx` : accordéons + `FAQPage` ; pas de recherche, pas de page FAQ centrale. |
| 07 | Rappel commercial | **absent** | `QuickContact.tsx:28-33` ne propose que le formulaire. |
| 08 | Indicateur de disponibilité | **absent** | Correct tant qu'aucun planning réel n'existe. |
| 09 | Estimation de surface | **partiel** | Un champ m² facultatif (`Estimator.tsx:229-233`) ; pas de saisie par dimensions, pas de mention « à valider ». |
| 10 | Suivi de demande | **absent** | Une référence `DE-…` est affichée (`:147`) mais ne mène nulle part. |

Hors cahier des charges : `NeglectSlider` (vieillissement de la toiture, `page.tsx:125`), et deux widgets codés mais jamais affichés (`ServiceSelector`, `PrepChecklist`).

### 2.6 Partie 13 — SEO technique, local, GEO

| Exigence | État | Référence |
|---|---|---|
| Titles uniques | fait, trop longs sur 20 pages | Pages villes : 71 à 86 caractères (`villes/[slug]/page.tsx:27` + gabarit `layout.tsx:23`). |
| Meta descriptions | fait | Accueil 191 caractères, tronquée (`page.tsx:18`). |
| Canonical | fait, domaine faux | Voir D1. |
| Sitemap XML | fait, 2 défauts | Contient une page noindex (`sitemap.ts:11`) ; `lastModified` = date du build pour tout (`:8,15-17`). |
| Robots.txt | fait | `robots.ts` |
| Structure Hn | fait, H1 d'accueil sans mot-clé | `page.tsx:57-60` ; titres de colonnes du pied de page en `h2` sur toutes les pages (`Footer.tsx:19,26,38,48`). |
| Données structurées | **partiel** | Pas de `LocalBusiness`, ni e-mail, téléphone, adresse, zone (`schema.ts:20-24`). |
| Open Graph | fait | `layout.tsx:27` ; image unique sauf villes. |
| Optimisation des médias | partiel | `next/image` partout, sources lourdes (voir D17). |
| Liens internes | fait | Fil d'Ariane, pied de page, villes proches (`villes/[slug]/page.tsx:196-198`) ; 2 ancres cassées (D7). |
| Indexation maîtrisée | fait | `NEXT_PUBLIC_NOINDEX`, noindex ciblés. |
| Cohérence des coordonnées (NAP) | **absent** | Ni téléphone ni adresse ; domaine et e-mail erronés. |
| Google Business Profile | **absent** | Prévu « après lancement » (`docs/geo-strategy.md:14-15`). |
| Pages locales utiles | **partiel** | 20 grandes villes jusqu'à 197 km ; dans l'Oise, seulement Compiègne et Beauvais (voir D4). |
| FAQ locales | partiel | 4 questions, dont 2 génériques identiques sur 20 pages (`villes/[slug]/page.tsx:51-52`). |
| Avis authentiques | absent (justifié) | — |
| GEO : informations claires et structurées | fait | Blocs « En bref » (`services/[slug]/page.tsx:96`, `zones-intervention/page.tsx:72-75`), `llms.txt`. |
| GEO : cohérence | **partiel** | `llms.txt` dit « secteur en cours de validation » (`llms.txt/route.ts:18`) quand le site annonce 200 km. |
| Blog avec brouillon, validation, publication | **absent** | 3 articles en dur dans `articles.ts`, tous datés du 25/11/2026 (`:37,148,245`). Pas de CMS. |

### 2.7 Partie 14 — Analytics et CRO

| Exigence | État | Référence |
|---|---|---|
| Google Analytics 4 | absent | — |
| Google Search Console | absent | Aucune balise de vérification (`layout.tsx:21-31`). |
| Meta Pixel | absent | — |
| Google Ads conversion | absent | — |
| Suivi des formulaires | partiel | 2 événements (`Estimator.tsx:99,130`). |
| Suivi des appels | absent | Pas de numéro. |
| Suivi des devis, conversions commerciales | absent | Côté CRM. |
| Respect du consentement | fait aujourd'hui | Aucune plateforme de consentement prête pour GA4 / Meta / Ads. |
| Tableau de bord commercial | absent | Hors site vitrine. |
| Tests A/B | absent | — |

### 2.8 Partie 16 — Légal et RGPD

| Exigence | État | Référence |
|---|---|---|
| Mentions légales | **partiel** | Provisoires (`mentions-legales/page.tsx:30-32`), presque tout « à compléter » ; hébergeur indiqué « Vercel Inc. » (`:55`) alors que la cible est Railway. |
| SIRET 98880970300016 | non renseigné | `site.ts:35` vide : prudent tant que le rattachement à l'entité n'est pas vérifié. |
| Confidentialité : responsable, finalités, durées, droits, pièces jointes, sécurité | fait, provisoire | `confidentialite/page.tsx:17-23,42-106` |
| Sous-traitants | **partiel** | Liste Resend et Vercel (`:86-87`) ; ne cite ni Google (Sheets / Apps Script), ni le CRM, ni Railway, pourtant destinataires réels (`route.ts:32-65`). |
| Politique de cookies | fait, 1 erreur | Décrit un stockage `de-prep` d'un widget qui n'est affiché nulle part (`cookies/page.tsx:41-44`). |
| Gestion du consentement | absent | Pas nécessaire aujourd'hui, obligatoire avant GA4 / Meta. |
| Consentement marketing | absent | Une seule case, obligatoire (`Estimator.tsx:254-257`). |
| Conditions générales | absent | — |

### 2.9 Partie 21 — Critères « Site » et « Conversion »

| Critère | État |
|---|---|
| Design premium | partiel (écart de palette, visuels non réels) |
| Hero 3D fonctionnel | fait à la lecture du code, non vérifié en rendu |
| Responsive, navigation, pages complètes | fait à la lecture ; non mesuré |
| Formulaires opérationnels | **non, tant que les variables d'envoi ne sont pas posées (503)** |
| Temps de chargement maîtrisé | non mesuré |
| Qualification des prospects | partiel (pas de source, pas de campagne) |
| Tracking | partiel |
| Réassurance | faible (aucune preuve réelle) |
| Notifications | partiel (entreprise oui, prospect non) |

---

## 3. Défauts constatés

Gravité : **A** bloquant avant mise en ligne, **B** important, **C** mineur.

### Incohérences de contenu

- **D1 (A) Domaine erroné.** `site.ts:11` et `.env.example:2` utilisent `https://www.droneeclat.fr`. Le domaine du cahier des charges est `drone-eclat.fr`. Sont touchés : canonical, sitemap, Open Graph, JSON-LD, `llms.txt` (tout passe par `absoluteUrl`, `site.ts:54-56`). La variante `www` contredit aussi la préférence du client. Correction en cours dans l'arbre de travail.
- **D2 (A) E-mail erroné et masqué.** `site.ts:17` : `contact@droneeclat.fr`, `pending: true`. Conséquence : aucun e-mail affiché nulle part (« bientôt », `contact/page.tsx:40`, `Footer.tsx:41`) et absent du JSON-LD (`schema.ts:20`). `.env.example:5` propose `devis@droneeclat.fr` comme expéditeur. Correction en cours.
- **D3 (A) Zone d'intervention contradictoire.** Quatre versions coexistent :
  - 200 km « validé le 25/11/2026 » (`site.ts:28-29`), repris dans `page.tsx:18,158,184`, `zones-intervention/page.tsx:13,60-61`, `pros.ts:43` ;
  - « secteur exact en cours de validation » (`faq.ts:10`, `llms.txt/route.ts:18`, pied de page « à confirmer » `Footer.tsx:42`) ;
  - « dans l'Oise » dans les titles et descriptions des prestations (`services.ts:35,37`) ;
  - « toute l'Oise » dans la communication du client (source : mémoire).
  Le cahier des charges interdit d'annoncer une zone non validée. À faire trancher par le client, puis une seule valeur dans `site.ts`.
- **D4 (B) Pages locales à contre-emploi.** Les 20 pages villes visent Paris, Lille, Le Havre (197 km), Calais (184 km), Dunkerque, Orléans (`cities.json`). Aucune page pour Senlis, Creil, Noyon, Chantilly, Crépy-en-Valois, Pont-Sainte-Maxence, pourtant décrits comme « cœur de secteur » (`zones-intervention/page.tsx:28-36`). La page Paris reconnaît que le vol y est interdit sans dérogation (`villes/[slug]/page.tsx:50`) tout en étant comptée comme « ville desservie » (`page.tsx:159`). Les pages partagent le même gabarit, les mêmes prestations, les mêmes bénéfices et deux questions identiques : risque de contenu jugé artificiel, que le cahier des charges proscrit.
- **D8 (B) Hébergeur.** « Vercel Inc. » dans `mentions-legales/page.tsx:55` et `confidentialite/page.tsx:87` ; `docs/deployment.md:3-15` décrit un déploiement Vercel. La cible est Railway.

### Bugs

- **D5 (A) Demandes réelles perdues en silence.** `route.ts:115-118` compare l'horloge du serveur à l'heure envoyée par le navigateur (`Estimator.tsx:62,125`). Si l'horloge du téléphone avance de plus que la durée de saisie, `Date.now() - started` est inférieur à 4000 : le serveur répond « ok » avec une fausse référence et **ne transmet rien**. Le prospect voit « Demande bien reçue ». Même issue pour un utilisateur dont le gestionnaire de mots de passe remplit le champ piège `website`.
- **D6 (B) Erreurs de formulaire invisibles.**
  - `Estimator.tsx:120` : après `validate(all)`, le code lit `errors`, qui est l'état d'avant la validation ; l'étape fautive n'est donc pas retrouvée et le formulaire ne bouge pas.
  - `:131` : les erreurs renvoyées par le serveur sont enregistrées mais l'utilisateur reste à l'étape 3 ; une erreur sur un champ de l'étape 1 ou 2 n'est jamais montrée.
  - `:96` : le focus est envoyé sur le premier `[aria-invalid="true"]`. Pour les boutons radio c'est le conteneur `div` (`:40`), non focalisable : le focus ne va nulle part.
- **D7 (C) Ancres et code mort.** `/#preparer` est lié depuis l'écran de confirmation (`Estimator.tsx:152`) et un article (`articles.ts:236`) ; cet identifiant n'existe sur aucune page. `PrepChecklist.tsx`, `ServiceSelector.tsx` et l'export `nav` (`site.ts:41-48`) ne sont utilisés nulle part.
- **D12 (B) Photos non transmises au CRM** (`route.ts:53-65`). Si seul le CRM est configuré, les photos sont perdues sans erreur.
- **D13 (C) Limites d'envoi.** 5 photos de 8 Mo passent le contrôle (`route.ts:109`, 45 Mo) puis sont encodées en base64 dans un seul appel vers Apps Script (`:42`) et Resend (`:77`) ; le dépassement des limites de ces services n'est pas géré. Atténué par la réduction côté navigateur, qui ne s'applique pas au HEIC (`Estimator.tsx:27`).
- **D14 (C) Limiteur de débit** basé sur le premier `x-forwarded-for` (`route.ts:105`), falsifiable, et en mémoire (`rate-limit.ts:5`).

### Contenus potentiellement trompeurs ou non vérifiables

- **D9 (A) Affirmations présentées comme des faits.**
  - « Des pilotes certifiés CATS » en titre (`page.tsx:171`) alors que l'équipe est entièrement `pending` (`team.ts:9-21`) et que la page À propos annonce les certificats « dès leur enregistrement » (`Sections.tsx:162`).
  - « 20 grandes villes desservies » en compteur (`page.tsx:159`) avec zéro chantier publié (`projects.ts:11`).
  - « Aucun chantier trop haut. Aucun trop grand. », « Du pavillon à la cathédrale », segment « Monuments historiques » illustré par Versailles (`page.tsx:22,38,135-136`).
  - « Des années de tranquillité », « Nettoyé, traité, oublié » (`page.tsx:27`), alors que `benefits.ts:2-3` interdit toute durée garantie et que le traitement anti-mousse par drone n'est pas validé (`pending-information.md:28`).
  - « 1 jour en général », « Étude gratuite sous 48 h » (`page.tsx:29,160`) : engagements à faire confirmer.
  - « Nos chantiers de l'Oise, publiés avec l'accord des clients » (`zones-intervention/page.tsx:181`) : il n'y en a aucun.
  - « Un toit neuf » (`page.tsx:58`) pour un nettoyage.
- **D10 (A) Avant / après simulés ou empruntés.**
  - Accueil : l'« avant » est fabriqué par calcul sur la photo d'un tiers (`page.tsx:84-87`), sous le titre « Glissez. Ça brille. » et le CTA « Le même résultat chez moi » (`:78-80`). L'étiquette « Simulation » existe, mais le CTA promet un résultat qu'aucun chantier ne démontre.
  - Villes : dix paires d'archives montrent des restaurations lourdes de cathédrales (Amiens : nettoyage au laser, cliché de 1912 contre 2008 ; `city-ba.json`) sous le titre « Même {ville}. Dix ans de moins. » et le sur-titre « Avant / après à {ville} » (`villes/[slug]/page.tsx:79`). Le texte alternatif dit « avant le nettoyage » (`:87`). La mention « Travaux non réalisés par Drone Éclat » est en petit, en bas (`:93`). Le rapprochement suggère un résultat que le drone ne produit pas.
- **D11 (B) Photos de tiers sans mention sur place.**
  - Étape « Le drone décolle » et carte « Maisons » : photo `e_drone_toiture_commons`, auteur « SI-DRONE prestation », CC BY-SA 4.0, soit le chantier d'une autre entreprise de drone (`page.tsx:34,43,46`, `stock.json`). Texte alternatif « Drone de nettoyage en action sur une toiture », aucune étiquette « illustration », aucun crédit sur la page. La règle interne l'exige pourtant (`stock.ts:3`), et la licence impose l'attribution.
  - Même absence d'étiquette pour les trois images des étapes (`page.tsx:45-47`), les cinq cartes de segments (`:140-148`) et le fond du CTA final (`:210`).
- **D15 (B) Logos fournisseurs.** SCALP et DALEP sont affichés sur l'accueil et À propos (`Sections.tsx:169-190`). `suppliers.ts:4` : « usage à confirmer auprès des marques » ; `pending-information.md:37` : « Logos non utilisés sans accord des marques ». L'accord n'est pas documenté.
- **D16 (C) HUD du hero.** « ALT », « TRAITÉ % » sont des valeurs de l'animation (`HeroStage.tsx:58-64`). Décoratif, mais visible comme une télémétrie.

### Accessibilité

- **A1 (B) Contraste insuffisant des boutons principaux.** Texte blanc sur `#0091eb` : **3,36:1** (`globals.css:147,150`, 14 px gras), sous le seuil AA de 4,5:1. Même couple pour l'étape courante du formulaire (`components.css:306`) et l'étiquette « Le résultat visé » en 11 px (`v3.css:224,226`).
- **A2 (B) Mots en accent bleu.** `#0091eb` sur blanc : 3,36:1 (`v4.css:9`, `components.css:73`). Acceptable seulement en très grand corps ; sur l'image du hero (ciel clair) le rapport tombe vers 2,8:1. Un jeton conforme existe déjà (`--c-blue-strong`, 5,07:1, `globals.css:15`).
- **A3 (B) Bordures de champs.** `--c-line-strong` `#b9c6d3` sur blanc : 1,74:1 (`globals.css:185`, cases radio `:206`), sous les 3:1 demandés pour les composants.
- **A4 (C) Focus.** Anneau global présent (`globals.css:95`, 3,36:1, suffisant). Sur les champs, l'anneau est remplacé par une bordure bleue et un halo à 16 % d'opacité (`globals.css:192`), peu visible.
- **A5 (C) ARIA.** `aria-invalid` posé sur un `div role="radiogroup"` sans nom accessible propre (`Estimator.tsx:40`) ; `role="dialog" aria-modal` sur le menu mobile placé dans le `header` (`Header.tsx:119`) ; les erreurs utilisent toutes `role="alert"` (`Estimator.tsx:159`), ce qui déclenche plusieurs annonces simultanées.
- **A6 (C) Cibles tactiles** de 32 à 40 px (`components.css:327,350`, `globals.css:169`).
- **A7 (fait) Mouvement réduit** : règle globale (`globals.css:231-233`), animations sous `no-preference` (`v4.css:27,43,50,175`), `Rotator` et `CountUp` (`Motion.tsx:11,42`), scène figée (`HeroScene.tsx:384-388`). Réserve : la 3D est quand même téléchargée pour afficher une image fixe (`HeroStage.tsx:40-46`).
- **A8 (fait)** : lien d'évitement (`layout.tsx:39`), `lang="fr"`, piège de focus du menu, curseur avant / après au clavier, FAQ en `<details>`.

### Performance

- **D17 (B) Poids de `public/` : 31 Mo**, dont 25 Mo pour `public/villes` (80 fichiers). 45 fichiers WebP dépassent 300 Ko ; le plus lourd fait 871 Ko pour 1600 × 3508 px (`villes/boulogne-sur-mer-1.webp`). `next/image` redimensionne à la demande (`next.config.mjs:13`), donc le visiteur ne télécharge pas ces sources ; le coût est ailleurs : dépôt et image de déploiement, et ré-optimisation de chaque image au premier appel après chaque déploiement sur Railway. 12,7 Mo servent aux seuls avant / après des villes (`sim/` 5,5 Mo, `avant-apres/` 7,3 Mo).
- **D18 (B) Coût de la scène 3D par image.**
  - La géométrie du tuyau est détruite et recréée à chaque image (`HeroScene.tsx:262-269`).
  - Pendant le nettoyage, la texture de toiture 1024 × 560 est recomposée et renvoyée au GPU à chaque image (`:98`, `:448`) ; pendant la phase `reset`, à chaque image aussi (`:459`).
  - Allocations dans la boucle : `NORMAL.clone()` six fois par image (`:300`), `:421`, `new THREE.Vector3` (`:264`).
  - Ombres 1536² en PCF doux + `ContactShadows` (`:481,496,513`).
  - Aucune dégradation automatique si le débit d'images chute.
- **D19 (B) Chargement de three.js.** `import * as THREE` (`HeroScene.tsx:11`) : le module minifié pèse environ 330 Ko avant compression, plus react-three-fiber et drei. Chargé sur tous les appareils jugés capables, mobile compris, 0,6 à 1,8 s après le premier rendu (`HeroStage.tsx:45-46`), sans attendre que le hero soit visible ni une interaction.
- **D20 (B) Build dépendant de Google Fonts** (`layout.tsx:2,17-19`) : `npm run build` échoue sans accès réseau à Google, constaté ici. Fragilité de déploiement, et appel à un tiers au build. Correction en cours (polices locales).
- **D21 (C)** Le poster du hero est un `<img>` brut de 1920 px servi tel quel aux écrans intermédiaires (`HeroStage.tsx:69-70`) ; poids faible (48 Ko), impact limité.
- **D22 (C) Les tests ne couvrent pas la 3D** : Playwright force SwiftShader (`playwright.config.ts:11`), que `canRun3D` rejette (`HeroStage.tsx:23`). Seule l'image d'attente est testée.

### SEO

- **S1 (A)** Canonical, sitemap et JSON-LD sur le mauvais domaine (D1).
- **S2 (B)** H1 d'accueil sans aucun terme recherché (`page.tsx:57-60`) : ni « démoussage », ni « drone », ni lieu.
- **S3 (B)** Titles des 20 pages villes de 71 à 86 caractères : tronqués dans les résultats.
- **S4 (B)** `/securite-reglementation/` est noindex (`:21`) mais figure dans le sitemap (`sitemap.ts:11`) et dans `llms.txt` (`llms.txt/route.ts:29`). C'est aussi la principale page de preuve réglementaire, et elle est hors index.
- **S5 (B)** Aucune donnée locale structurée : pas de `LocalBusiness`, pas d'adresse, pas de téléphone, pas de `areaServed` (`schema.ts:20-24`, conditionnés à des champs `pending`).
- **S6 (C)** `lastModified` identique pour toutes les pages à chaque build (`sitemap.ts:8`).
- **S7 (C)** Le layout pose `canonical: '/'` par défaut (`layout.tsx:26`) : toute future page qui oublie de le redéfinir pointera vers l'accueil. Aujourd'hui seule `/studio/` est concernée (noindex).
- **S8 (C)** `/studio/` est à la fois bloquée par robots (`robots.ts:8`) et noindex : le blocage empêche de lire le noindex.
- **S9 (C)** Meta description d'accueil de 191 caractères (`page.tsx:18`).
- **S10 (C)** Trois articles publiés le même jour, auteur « Organisation » (`journal/[slug]/page.tsx:164`) : faible signal d'expertise.

### Sécurité (signalé pour l'équipe concernée)

- En-têtes présents (`next.config.mjs:2-8`) mais **pas de Content-Security-Policy**. Le vérificateur de zone appelle `geo.api.gouv.fr` depuis le navigateur (`ZoneChecker.tsx:37`).

---

## 4. Corrections et améliorations, par priorité

Effort : S moins d'une demi-journée, M un à deux jours, L plus de deux jours.

### Priorité 1 — Avant toute mise en ligne

| # | Action | Fichiers | Effort | Impact attendu | Vérification |
|---|---|---|---|---|---|
| 1 | Fixer le domaine `https://drone-eclat.fr` (sans `www`) et l'e-mail `contact@drone-eclat.fr`, passer `pending` à `false`. Finaliser et commiter la modification en cours. | `src/config/site.ts:11-17`, `.env.example:2,5`, `docs/deployment.md` | S | SEO : canonical et sitemap valides. Conversion : e-mail enfin cliquable. | `git grep -i droneeclat` ne renvoie rien ; `/sitemap.xml` et `<link rel="canonical">` en `drone-eclat.fr` ; e-mail visible sur `/contact/` et dans le pied de page. |
| 2 | Corriger la perte silencieuse de demandes : mesurer la durée de saisie côté navigateur (envoyer une durée, pas une date), et en cas de doute transmettre la demande marquée « suspecte » au lieu de la jeter. | `src/app/api/devis/route.ts:115-118`, `Estimator.tsx:62,125` | S | Conversion : plus aucune demande réelle perdue. | Test : horloge du navigateur avancée de 10 min, la demande arrive bien dans `.leads/`. |
| 3 | Rendre l'envoi opérationnel en production : poser les variables d'un canal au moins, puis faire une demande réelle de bout en bout avec photos. Envoyer les photos au CRM ou un lien vers elles. | Variables Railway, `route.ts:53-65` | M | Conversion : aujourd'hui 100 % des demandes échoueraient (503). | Demande de test reçue par e-mail, dans le tableur et dans le CRM, photos comprises. |
| 4 | Faire trancher la zone par le client (toute l'Oise, ou un rayon), puis une seule valeur et une seule formulation partout. | `site.ts:28-31`, `page.tsx:18,158,184`, `faq.ts:10`, `llms.txt/route.ts:18`, `zones-intervention/page.tsx:13,60-61`, `services.ts:35-37`, `pros.ts:43` | S | Confiance, SEO local, conformité au cahier des charges. | Une recherche de « 200 km », « en cours de validation » et « Oise » donne des formulations concordantes. |
| 5 | Retirer ou reformuler les affirmations non prouvées : « certifiés CATS », « 20 grandes villes desservies », « Aucun chantier trop haut », « Des années de tranquillité », « Nos chantiers de l'Oise ». | `page.tsx:22,27,136,159,171`, `zones-intervention/page.tsx:181` | S | Risque juridique (pratique trompeuse) écarté ; crédibilité. | Relecture : chaque chiffre ou titre renvoie à une donnée non `pending`. |
| 6 | Avant / après : retirer les paires de cathédrales restaurées des pages villes ; sur l'accueil, garder la simulation mais changer le CTA « Le même résultat chez moi ». | `villes/[slug]/page.tsx:75-96`, `city-ba.json`, `page.tsx:78-87` | S | Risque de tromperie écarté ; 7 Mo d'images en moins. | Aucune image d'un chantier tiers sous un titre « avant / après ». |
| 7 | Remplacer la photo du drone d'un concurrent ; étiqueter et créditer sur place toutes les photos d'illustration de l'accueil. | `page.tsx:34,45-47,140-148,210`, `Motion.tsx:77,89` | S | Conformité aux licences ; honnêteté. | Chaque photo tierce porte une légende « Photo d'illustration » et son crédit. |
| 8 | Corriger hébergeur et sous-traitants dans les pages légales (Railway, Google, CRM) ; retirer la ligne `de-prep` ; faire relire. Vérifier le rattachement du SIRET avant de l'afficher. | `mentions-legales/page.tsx:55`, `confidentialite/page.tsx:84-89`, `cookies/page.tsx:36-52` | S + relecture juridique | Conformité (cahier des charges, partie 16). | Bandeau « document provisoire » retiré après validation écrite. |
| 9 | Obtenir l'accord écrit de SCALP et DALEP, ou retirer les logos. | `Sections.tsx:169-190`, `page.tsx:166` | S | Risque de marque écarté. | Accord archivé, ou section sans logo. |

### Priorité 2 — Conversion

| # | Action | Fichiers | Effort | Impact attendu | Vérification |
|---|---|---|---|---|---|
| 10 | Corriger la navigation d'erreurs du formulaire : calculer l'étape fautive à partir du résultat de validation, y revenir aussi pour les erreurs serveur, donner le focus au premier champ réel. | `Estimator.tsx:82-98,118-136` | S | Moins d'abandons sur erreur. | Test : erreur serveur sur le code postal, le formulaire revient à l'étape 1 avec le focus dans le champ. |
| 11 | Capturer la source : à la première page vue, mémoriser `utm_*`, `gclid`, `fbclid`, référent externe et page d'entrée ; les joindre à la demande. | `Estimator.tsx:72`, `lead.ts:17-34`, `route.ts:21-23,120-124`, nouveau petit module | M | Mesure du coût par demande par canal (règle 4). Indispensable avant toute publicité. | Arrivée avec `?utm_source=test`, navigation sur 3 pages, envoi : la source figure dans la demande. |
| 12 | Suivre le tunnel : événement à la première interaction, à chaque étape validée, à chaque erreur, à l'ajout de photo ; `data-track` sur les `mailto:`, le téléphone de la barre mobile et les CTA oubliés. | `Estimator.tsx:94-101,103-116`, `contact/page.tsx:40`, `Footer.tsx:16,41`, `StickyCta.tsx:28`, `page.tsx:66` | S | Visibilité sur les abandons (règle 7). | Les événements apparaissent dans l'outil de mesure pour un parcours complet. |
| 13 | Sauvegarde temporaire du formulaire (hors photos) et vrai récapitulatif modifiable à la dernière étape. | `Estimator.tsx:58,67-73,261-265` | M | Moins de pertes sur mobile (rechargement, appel entrant). | Rechargement à l'étape 2 : les réponses sont toujours là. |
| 14 | Remonter surface, matériau et état : les sortir du bloc replié sous forme de choix rapides facultatifs ; ajouter le champ adresse ; préciser que la surface sera validée. | `Estimator.tsx:226-244`, `lead.ts:27` | M | Demandes mieux qualifiées (étapes 3 à 6, widget 09). | Part des demandes avec surface renseignée, avant et après. |
| 15 | E-mail d'accusé de réception au prospect, avec la référence et la suite. | `route.ts:67-83` | S | Réassurance, moins de doublons (critère « Notifications »). | E-mail reçu sur l'adresse de test. |
| 16 | Afficher un numéro de téléphone dès qu'il existe et ajouter une demande de rappel (nom, téléphone, créneau) dans la bulle de contact et la barre mobile. | `site.ts:18`, `QuickContact.tsx:27-34`, `StickyCta.tsx:27-29`, `route.ts` | M | Second canal de conversion, souvent le premier sur mobile pour ce métier (widget 07). | Demande de rappel reçue ; clic d'appel suivi. |
| 17 | Premier écran : H1 explicite (« Démoussage et nettoyage de toiture par drone » + lieu), slogan en sur-titre, ligne de zone, CTA secondaire « Envoyer mes photos ». Ajouter une section des trois prestations (le composant `ServiceSelector` existe). | `page.tsx:53-70`, `ServiceSelector.tsx` | S à M | Règle 1 et SEO (S2) ; liens internes vers les pages prestations depuis l'accueil. | Test des cinq secondes sur 5 personnes ; H1 contenant activité et lieu. |

### Priorité 3 — SEO, accessibilité, performance

| # | Action | Fichiers | Effort | Impact attendu | Vérification |
|---|---|---|---|---|---|
| 18 | Refondre les pages locales : priorité aux communes de l'Oise (Compiègne, Senlis, Creil, Beauvais, Noyon, Chantilly, Crépy-en-Valois…), contenu propre à chacune ; retirer ou désindexer les villes où l'entreprise n'interviendra pas réellement. | `cities.json`, `villes/[slug]/page.tsx`, `Footer.tsx:46-51`, `sitemap.ts:17` | L | SEO local sur la zone réellement servie ; fin du risque de pages artificielles. | Chaque page locale a au moins un contenu unique vérifiable ; liste validée par le client. |
| 19 | Raccourcir les titles des villes sous 60 caractères, ramener la description d'accueil sous 160, retirer la page noindex du sitemap et de `llms.txt`, dates de modification réelles, supprimer le canonical par défaut du layout. | `villes/[slug]/page.tsx:27`, `page.tsx:18`, `sitemap.ts:8-18`, `llms.txt/route.ts:29`, `layout.tsx:26` | S | Affichage propre dans les résultats ; signaux cohérents. | Test Playwright : aucun title de plus de 60 caractères ; aucune URL noindex dans le sitemap. |
| 20 | Faire valider puis indexer `/securite-reglementation/` ; activer `LocalBusiness` (adresse, téléphone, zone, `sameAs`) dès que les données sont confirmées ; créer la fiche Google Business Profile avec les mêmes coordonnées ; ajouter la vérification Search Console. | `securite-reglementation/page.tsx:15`, `schema.ts:9-26`, `site.ts:18-34`, `layout.tsx:21-31` | M | SEO local et GEO : entité identifiable par Google et les moteurs de réponse. | Test des résultats enrichis sans erreur ; fiche Google validée ; propriété Search Console vérifiée. |
| 21 | Contrastes : fond des boutons en `--c-blue-strong` (ou texte marine), accents en `--c-blue-strong` hors très grands titres, bordures de champs à 3:1, anneau de focus visible sur les champs. | `globals.css:147,185,192,206`, `v4.css:9`, `components.css:73,306` | S | Lisibilité des CTA, conformité AA. | Contrôle automatique (axe) sans erreur de contraste sur `/` et `/contact/`. |
| 22 | Alléger la scène : mettre à jour le tuyau sans recréer la géométrie, n'envoyer la texture au GPU qu'une image sur deux ou trois, supprimer les allocations dans la boucle, baisser la qualité si le débit chute, ne pas charger la 3D en mouvement réduit, attendre que le hero soit visible. | `HeroScene.tsx:262-269,300,421,448,459`, `HeroStage.tsx:39-47` | M | Fluidité et autonomie sur mobile ; moins de JavaScript pour une partie des visiteurs. | Profil Chrome sur un téléphone milieu de gamme : 50 images/s stables, pas de pic de ramasse-miettes ; INP et TBT mesurés avant / après. |
| 23 | Recompresser les sources d'images (largeur 1600 px max, qualité ~75, cible moins de 200 Ko), supprimer les fichiers devenus inutiles (points 6 et 18). | `public/villes/**`, `public/illustrations/libres/**`, `scripts/fetch-photos.mjs` | S | Dépôt et déploiement plus légers, premières réponses d'images plus rapides. | `du -sh public` sous 10 Mo ; aucun fichier au-dessus de 300 Ko. |
| 24 | Polices locales : finaliser le passage à `next/font/local` en cours, puis vérifier que `npm run build` passe sans réseau. | `layout.tsx:2,17-19`, `src/fonts/` | S | Build fiable sur Railway ; aucun appel tiers. | `npm run build` réussi hors ligne ; rendu des polices identique. |
| 25 | Nettoyage : ancres `/#preparer`, composants morts (ou les brancher, voir 17), cibles tactiles à 44 px, `role="alert"` unique par étape, fusion progressive de `v3.css` / `v4.css` dans les fichiers de composants. | `Estimator.tsx:40,152,159`, `articles.ts:236`, `PrepChecklist.tsx`, `site.ts:41-48`, `components.css:327,350`, CSS | M | Dette réduite, parcours sans lien mort. | Test de liens étendu aux ancres ; aucun export inutilisé. |

### Hors périmètre immédiat, à planifier

- **Assistant IA** (widget 04), **suivi de demande** (10), **disponibilités** (08) : dépendent du CRM et d'une base de connaissances validée ; ne pas simuler.
- **GA4, Meta Pixel, Google Ads** : à n'ajouter qu'avec une plateforme de consentement ; le point 11 est le préalable utile.
- **CMS de blog** avec brouillon et validation : à porter par le back-office.
- **Direction artistique sombre** demandée par le cahier des charges : le site est clair ; décision à faire prendre par le client sur aperçu, avant tout chantier de style.
