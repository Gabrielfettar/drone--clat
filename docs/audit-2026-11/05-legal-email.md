# Audit 05 : conformité, légal, email (Drone Éclat)

> Rédigé le 30 novembre 2026. Lecture seule : aucun fichier du dépôt, aucun DNS et aucun email n'a été modifié ou envoyé.
> **Ce document n'est pas un avis juridique.** Il rassemble des faits sourcés. Les points marqués « à valider » relèvent d'un expert-comptable, d'un avocat, de la CMA, de la DSAC ou d'un courtier.
> Convention : chaque fait porte son URL. « Non vérifié » = aucune source officielle n'a pu être lue pendant cette session.

## Résumé des points bloquants

1. **Le SIRET 98880970300016 est celui d'une entreprise individuelle (une seule personne).** Un projet à trois ne peut pas avoir trois « associés » dans une entreprise individuelle. La structure juridique de Drone Éclat doit être tranchée avant toute publication des mentions légales.
2. **Le site pointe par défaut vers le mauvais domaine.** `src/config/site.ts` utilise `https://www.droneeclat.fr` et `contact@droneeclat.fr`, alors que `droneeclat.fr` n'existe pas dans le DNS (NXDOMAIN) et que le domaine réel est `drone-eclat.fr`.
3. **Les mentions légales citent Vercel comme hébergeur** alors que la cible est Railway, et tous les champs d'identification obligatoires sont vides.
4. **TVA** : le site Tim Éclat se déclare en franchise en base de TVA. Si Drone Éclat est rattaché à la même entreprise, les contenus « TVA 10 % » du site sont incohérents.
5. **Le CRM et le dialer** (prospection par email et par téléphone) ne sont couverts par aucune des pages légales, et le démarchage téléphonique des consommateurs sans consentement est interdit depuis le 11 août 2026.

---

## 1. Vérification du SIRET 98880970300016 (SIREN 988809703)

### 1.1 Ce qui est vérifié

Source officielle interrogée le 30/11/2026 : API Recherche d'entreprises de l'État (celle qui alimente l'Annuaire des entreprises), https://recherche-entreprises.api.gouv.fr/search?q=988809703

| Donnée | Valeur lue | Statut |
|---|---|---|
| SIREN | 988809703 | Vérifié |
| SIRET du siège | 98880970300016 | Vérifié (correspond au SIRET communiqué) |
| Catégorie juridique | 1000 = entrepreneur individuel (`est_entrepreneur_individuel: true`) | Vérifié |
| Code APE/NAF | 81.21Z | Vérifié |
| Date de création | 5 juillet 2025 | Vérifié |
| État administratif | A = actif | Vérifié |
| Dirigeant | une personne physique | Vérifié (identité masquée) |
| Nom, adresse, nom commercial, enseignes | `[NON-DIFFUSIBLE]` | **Non vérifiable** : le titulaire a demandé la non-diffusion de ses données dans Sirene |

Contrôle arithmétique fait localement : le SIREN et le SIRET respectent la clé de Luhn (numéros bien formés).

Le libellé officiel du code 81.21Z (« Nettoyage courant des bâtiments » dans la nomenclature INSEE) n'a pas été relu sur insee.fr pendant cette session : non vérifié en ligne.

### 1.2 Ce qui n'est confirmé que par déclaration de l'intéressé

Le site public de Tim Éclat (https://timeclat-detailing.fr/, section « Mentions légales », lu le 30/11/2026) affiche lui-même :

- entrepreneur individuel (micro-entreprise), nom commercial « Tim Éclat », responsable de la publication : Timothey Galle ;
- SIRET 988 809 703 00016 ;
- siège : 5 rue Aubrelicque, 60200 Compiègne ;
- APE 8121Z ; immatriculation au RNE le 03/07/2025 ;
- TVA non applicable (franchise en base, art. 293 B du CGI) ;
- hébergeur : Hostinger International Ltd.

Ces éléments sont **cohérents** avec Sirene (même SIRET, même APE, entrepreneur individuel, dates à deux jours près : 03/07/2025 côté site, 05/07/2025 côté Sirene). Mais Sirene ne publie ni le nom ni le nom commercial, donc **le lien « ce SIRET = Tim Éclat » repose sur la seule déclaration du site Tim Éclat**, pas sur un registre.

### 1.3 Ce qui n'a pas pu être vérifié

- Fiche annuaire-entreprises.data.gouv.fr : page protégée contre les robots, illisible. https://annuaire-entreprises.data.gouv.fr/entreprise/988809703
- Avis de situation INSEE : lecture automatisée refusée. https://api-avis-situation-sirene.insee.fr/identification/pdf/98880970300016
- Pappers, data.inpi.fr, societe.com : pages inaccessibles depuis cette session.
- Donc non vérifiés : nom commercial réellement déclaré au RNE, nombre d'établissements, adresse actuelle du siège, numéro de TVA, immatriculation RNE.

**À faire par le client (5 minutes)** : télécharger son avis de situation Sirene et son extrait RNE (guichet unique INPI), et les transmettre. Ce sont les seules pièces qui tranchent.

### 1.4 Drone Éclat peut-il se rattacher à ce SIRET ?

**Réponse courte : techniquement oui pour une activité exercée par le seul titulaire, mais pas tel quel pour un projet à trois, et pas sans formalités.**

Faits sourcés :

- Une entreprise individuelle porte le nom et le prénom de l'entrepreneur, obligatoirement accompagnés de « EI » ou « entrepreneur individuel » sur tous les documents professionnels. https://entreprendre.service-public.gouv.fr/vosdroits/F23283
- Le nom commercial est facultatif ; s'il est utilisé, il doit être déclaré au registre via le guichet des formalités des entreprises, dans le mois s'il est adopté après l'immatriculation. Même source.
- **Le RCS n'accepte pas plusieurs noms commerciaux pour un même établissement.** Même source (fiche vérifiée en 2023). Tim Éclat étant au RNE, l'application de cette règle à son cas est à confirmer auprès du guichet unique ou de la CMA : non vérifié.
- Un micro-entrepreneur peut exercer plusieurs activités distinctes dans la même structure. Les plafonds sont alors communs : 83 600 € de chiffre d'affaires pour les prestations de services, et franchise de TVA jusqu'à 37 500 € pour les services. https://www.justice.fr/fiche/micro-entrepreneur-on-cumuler-plusieurs-activites-independantes (mise à jour le 21/02/2026) et https://entreprendre.service-public.gouv.fr/actualites/A18813
- L'ajout d'activité, le changement de nom commercial et le changement d'adresse se déclarent sur le guichet des formalités des entreprises. Un déménagement d'établissement entraîne un **nouveau SIRET** (le SIREN est conservé). https://entreprendre.service-public.gouv.fr/vosdroits/F36250

Conséquences pour Drone Éclat :

| Scénario | Ce que cela implique | SIRET 98880970300016 utilisable ? |
|---|---|---|
| A. Drone Éclat = seconde activité de l'entreprise individuelle de Tim | Déclarer l'ajout d'activité et le nom « Drone Éclat » (second nom commercial, enseigne ou second établissement : à confirmer). Mentions légales au nom de « Prénom Nom EI ». Tim est seul responsable et seul propriétaire ; les deux autres personnes sont salariés ou sous-traitants avec leur propre SIRET. Plafonds micro et franchise de TVA partagés avec Tim Éclat. | Oui, après formalités |
| B. Drone Éclat = société (SAS, SARL…) créée par les trois | Nouvelle personne morale, **nouveau SIREN**. Les mentions légales doivent porter la dénomination, la forme, le capital et le RCS de la société. | **Non** |
| C. Situation actuelle sans formalité (trois personnes exploitent ensemble sous le SIRET de Tim) | Risque de requalification en société créée de fait, responsabilité personnelle de Tim sur tout. Non vérifié, à faire analyser par un avocat. | À éviter |

### 1.5 Points à confirmer par le client

1. Qui exploite juridiquement Drone Éclat : Tim seul, ou une société à créer à trois ? Quel est le rôle contractuel des deux autres (associé, salarié, sous-traitant, pilote indépendant) ?
2. Le nom « Drone Éclat » et l'activité drone ont-ils été déclarés au guichet unique ? (D'après l'API, le code APE reste 81.21Z et le nom commercial n'est pas diffusé.)
3. L'adresse du siège affichée sur le site Tim Éclat (5 rue Aubrelicque) est-elle toujours l'adresse actuelle de l'entreprise ? Si l'établissement a déménagé, le SIRET change.
4. Régime de TVA : franchise en base (comme l'affiche Tim Éclat) ou assujetti ? Le site Drone Éclat contient une page `/aides-tva/` et `site.vatRegistered = true (pending)`. En franchise, on ne facture ni 10 % ni 20 %, et on ne récupère pas la TVA sur l'achat du drone. À valider avec un expert-comptable.
5. Le plafond micro (83 600 € de services, toutes activités confondues) est-il compatible avec le prévisionnel drone + detailing ?
6. Qualification et assurance : le nettoyage et le traitement de toitures peuvent relever des métiers du bâtiment (qualification artisanale, assurance décennale selon la nature des travaux). Non vérifié, à poser à la CMA Hauts-de-France et à l'assureur.
7. L'exploitant UAS enregistré sur AlphaTango, l'assureur et le titulaire du Certibiocide doivent être **la même entité** que celle des mentions légales et des factures. Le pilote licencié est une troisième personne : son lien avec l'exploitant doit être écrit.
8. Numéro de TVA intracommunautaire : la valeur théorique calculée à partir du SIREN serait FR50988809703, mais elle n'a pas été vérifiée dans VIES et un micro-entrepreneur en franchise n'en dispose pas forcément. **À ne pas publier sans confirmation.**

---

## 2. Mentions légales, confidentialité, cookies

Référence pour les champs obligatoires : fiche officielle « Mentions obligatoires sur le site internet d'une entreprise », vérifiée le 13/10/2026 (LCEN art. 1-1, 1-2, 6 et 19 ; loi Informatique et Libertés art. 82). https://entreprendre.service-public.gouv.fr/vosdroits/F37351
Sanction citée par cette fiche pour l'absence des mentions d'identification : 75 000 € d'amende pour une entreprise individuelle, 375 000 € pour une société.

### 2.1 Mentions légales (`src/app/mentions-legales/page.tsx`)

| Champ obligatoire | État dans la page | Commentaire |
|---|---|---|
| Nom et prénom + « EI » (entreprise individuelle) ou dénomination, forme et capital (société) | **Manquant** (« à compléter ») | Dépend du choix de structure (§ 1.4) |
| Nom commercial | Présent (« Drone Éclat ») | |
| Adresse de domiciliation ou du siège | **Manquant** (« commune envisagée : Compiègne ») | |
| Adresse e-mail | **Provisoire et erronée** : `contact@droneeclat.fr` | Le client impose `contact@drone-eclat.fr` |
| Numéro de téléphone | **Manquant** | Obligatoire selon la fiche officielle |
| SIRET | **Manquant** (`site.siret` vide) | Ne pas renseigner 98880970300016 avant décision sur la structure |
| N° RCS ou RNE | **Manquant** | |
| N° de TVA intracommunautaire, si applicable | **Manquant** | En franchise : pas de numéro à afficher, mention de franchise sur devis et factures |
| Directeur de la publication | **Manquant** | |
| Hébergeur : nom, adresse, téléphone | **Provisoire et incohérent** : « Vercel Inc. », adresse et contact vides | La cible est Railway. Raison sociale, adresse et téléphone de Railway à relever sur ses documents officiels : non vérifié |
| Nom de domaine affiché | **Erroné** : `www.droneeclat.fr` | Domaine réel : `drone-eclat.fr` |
| Activité réglementée : autorité ayant délivré l'autorisation | Partiel (bloc « Activité drone », valeurs vides) | N° d'exploitant UAS, autorisation DSAC s'il y en a une |
| Médiateur de la consommation (nom, adresse, site) | **Manquant** | Obligatoire pour tout professionnel qui vend à des consommateurs ; amende de 3 000 € (EI) ou 15 000 € (société). https://entreprendre.service-public.gouv.fr/vosdroits/F33338 (vérifié le 16/10/2026) |
| Propriété intellectuelle, responsabilité, liens, droit applicable | Présent | |
| Assurance RC professionnelle (assureur, zone couverte) | **Manquant** | Non exigé par la fiche LCEN ; à vérifier selon le caractère artisanal de l'activité |
| CGV | Absentes | Obligatoires seulement en cas de vente en ligne aux particuliers d'après la fiche. Le site fonctionne par devis : à faire confirmer, et prévoir des conditions jointes aux devis |
| Accessibilité | Non mentionnée | La fiche officielle évoque une obligation d'accessibilité depuis le 28/06/2025 : périmètre exact à faire valider |

### 2.2 Politique de confidentialité (`src/app/confidentialite/page.tsx`)

Référence : liste des informations à fournir (RGPD art. 13), reprise par la même fiche officielle. https://entreprendre.service-public.gouv.fr/vosdroits/F37351

| Information obligatoire | État | Commentaire |
|---|---|---|
| Identité et coordonnées du responsable de traitement | **Provisoire** (raison sociale et adresse à compléter) | |
| Coordonnées du DPO, s'il est désigné | Absent | Désignation probablement non obligatoire ici : à confirmer |
| Finalités | Présent | Devis, recontact, suivi de chantier |
| Bases légales | Présent, à clarifier | La page invoque les mesures précontractuelles (6.1.b) tout en parlant d'une case qui « confirme que vous acceptez » : mélange contrat / consentement à faire corriger par un juriste |
| Caractère obligatoire ou facultatif des champs | Partiel | Seuls le message et les photos sont dits facultatifs |
| Destinataires et sous-traitants | **Incomplet** | Cités : Resend, hébergeur (Vercel, provisoire), messagerie (à compléter), geo.api.gouv.fr, Plausible. **Non cités alors qu'ils sont dans le dépôt** : Google Sheets et Google Agenda (`integrations/google-sheets`, `crm/`), base PostgreSQL et hébergement Railway du CRM, Twilio (`dialer/`), API Anthropic (brouillons de réponse du CRM), Pappers, messagerie Hostinger |
| Transferts hors UE et garanties | **Provisoire** (« à vérifier ») | Resend conserve toutes les données de compte aux États-Unis, quelle que soit la région d'envoi. https://resend.com/docs/dashboard/domains/regions |
| Durées de conservation | Présent (propositions) | 3 ans prospects, 10 ans factures. Principe et exemple des 10 ans : https://www.cnil.fr/fr/passer-laction/les-durees-de-conservation-des-donnees . La durée de 3 ans pour les prospects n'a pas été retrouvée sur une page CNIL lue pendant cette session : non vérifié |
| Droits (accès, rectification, effacement, limitation, opposition, portabilité) et délai d'un mois | Présent | Ajouter le retrait du consentement et l'opposition à la prospection |
| Réclamation auprès de la CNIL | Présent | |
| Décision automatisée | Présent | |
| Pièces jointes (photos) | Présent | |
| Images captées par le drone | Présent | |
| Sécurité | Présent, sommaire | |
| **Prospection commerciale et consentement marketing** | **Manquant** | Le cahier des charges prévoit relances, demandes d'avis et le CRM contient campagnes email et dialer. Aucune information ni case de consentement distincte |
| Source des données collectées indirectement (art. 14) | **Manquant** | Le CRM crée des fiches prospects à partir de sources externes |

Règles de prospection à intégrer (CNIL, page du 10/06/2026) : consentement préalable pour les particuliers, sauf clients existants et services analogues ; pour les professionnels, information et droit d'opposition, avec un message en rapport avec leur profession ; identification de l'expéditeur et moyen de refus dans chaque message. https://www.cnil.fr/fr/la-prospection-commerciale-par-courrier-electronique

Démarchage téléphonique : depuis le 11 août 2026, il est interdit d'appeler un consommateur à des fins commerciales sans son consentement préalable (valable un an au plus), sauf contrat en cours ; appels possibles du lundi au vendredi, 10 h à 13 h et 14 h à 20 h ; un contrat conclu après un démarchage non conforme n'est pas valable. La page ne précise pas le sort des appels vers des professionnels. https://entreprendre.service-public.gouv.fr/actualites/A19003 → **le dialer ne doit pas être utilisé vers des particuliers sans preuve de consentement** ; usage B2B à faire valider.

### 2.3 Cookies (`src/app/cookies/page.tsx`)

Référence : l'entreprise doit recenser ses traceurs, informer, et recueillir le consentement avant dépôt sauf traceurs strictement nécessaires ; certains traceurs de mesure d'audience peuvent être exemptés sous conditions. https://entreprendre.service-public.gouv.fr/vosdroits/F31228 (vérifié le 13/10/2026)

| Exigence | État | Commentaire |
|---|---|---|
| Inventaire des traceurs et finalités | Présent | Un seul élément : `de-prep` en localStorage (vérifié dans `src/components/widgets/PrepChecklist.tsx`). Aucun `document.cookie`, aucune police ou carte tierce trouvée dans `src/` |
| Bandeau de consentement | Absent, cohérent aujourd'hui | Aucun traceur soumis à consentement sur le site public |
| Mesure d'audience | **Provisoire** | Plausible chargé depuis `plausible.io` si `NEXT_PUBLIC_PLAUSIBLE_DOMAIN` est défini. Conditions CNIL de l'exemption : finalité limitée à la mesure d'audience pour le seul éditeur, pas de suivi entre sites, statistiques anonymes, pas de recoupement ni de transmission à des tiers, information des visiteurs, engagement contractuel du prestataire. https://www.cnil.fr/fr/mesurer-la-frequentation-de-vos-sites-web-et-de-vos-applications . Cette page ne cite pas Plausible : son exemption est **non vérifiée** et doit être documentée |
| Moyen de retirer ou modifier son choix | Sans objet aujourd'hui | À créer dès qu'un traceur non exempté est ajouté (pixel Meta, Google Ads, vidéo ou carte embarquée) |
| Back-office (CRM) | Non couvert | Le CRM utilise localStorage et une session d'authentification : usage interne, strictement nécessaire, mais à mentionner dans une notice interne |

### 2.4 Informations à demander au client

1. Structure juridique retenue (§ 1.4) et, selon le cas : nom et prénom de l'entrepreneur, ou dénomination, forme, capital.
2. Avis de situation Sirene et extrait RNE ou Kbis à jour.
3. Adresse de domiciliation de l'entreprise (actuelle).
4. Numéro de téléphone professionnel à publier.
5. Numéro RNE ou RCS ; régime de TVA et, s'il existe, numéro de TVA.
6. Nom du directeur de la publication.
7. Hébergeur définitif du site et du CRM (Railway ?), et région d'hébergement.
8. Médiateur de la consommation choisi (adhésion à faire avant de le citer).
9. Assureur RC professionnelle, numéro de police, activités couvertes (pulvérisation, dérive, pollution), zone géographique.
10. Numéro d'exploitant UAS (AlphaTango), nom de l'entité enregistrée, autorisations DSAC éventuelles.
11. Titulaire(s) du CATS et du Certibiocide, organisme et date.
12. Liste réelle des outils qui reçoivent des données de prospects (Google Workspace, Hostinger Mail, Twilio, Anthropic, Pappers, Resend ou autre) et contrats de sous-traitance (DPA) correspondants.
13. Durées de conservation validées et personne chargée de répondre aux demandes RGPD.
14. Souhaite-t-il faire de la prospection par email ou par téléphone, et vers qui (particuliers, professionnels) ?
15. Orthographe définitive du domaine : confirmer `drone-eclat.fr`.

---

## 3. Réglementation drone : `docs/regulation.md` est-il à jour ?

**Verdict : le fond reste exact, mais la note doit être complétée sur sept points.** Rien de ce qui a été lu ne contredit ses conclusions principales (pulvérisation = catégorie Spécifique, scénarios nationaux supprimés, phytos interdits sur bâtiments, biocide par drone = zone grise).

### 3.1 Points confirmés

| Affirmation de regulation.md | Statut | Source |
|---|---|---|
| Scénarios nationaux S-1, S-2, S-3 supprimés depuis le 1er janvier 2026 | Confirmé | https://www.ecologie.gouv.fr/politiques-publiques/exploitation-drones-categorie-specifique (mise à jour le 13/07/2026) |
| STS-01 = classe C5, STS-02 = classe C6, régime déclaratif ; hors STS = autorisation DSAC via METEOR ; PDRA-S01 = STS-01 sans classe C5 | Confirmé | Même page |
| Enregistrement d'exploitant sur AlphaTango avant toute activité ; identification à distance exigée en Spécifique depuis le 01/01/2024 | Confirmé | Même page |
| Responsabilité de plein droit pour les dommages au sol ; vérifier la couverture d'assurance | Confirmé | Même page |
| Déclaration préalable au préfet en zone peuplée : **10 jours ouvrables**, portail AlphaTango ou CERFA 15476 ; zone peuplée = moins de 50 m d'une agglomération ou moins de 150 m d'un rassemblement | **Confirmé sur Légifrance** (le point 6 du § 7 de regulation.md peut être levé) | https://www.legifrance.gouv.fr/loda/id/JORFTEXT000042635803 (version en vigueur lue le 30/11/2026) |
| Dérogations (nuit, hauteur) : demande au préfet 30 jours avant | Confirmé | https://www.ecologie.gouv.fr/politiques-publiques/exploitation-drones-categorie-specifique |
| BAPD obtenus par déclaration sur l'honneur invalides depuis le 01/01/2026 ; vol en Ouverte interdit en espace public en agglomération | Confirmé | https://www.ecologie.gouv.fr/politiques-publiques/exploitation-drones-categorie-ouverte (mise à jour le 03/09/2026) |
| Phytos par drone : décret n° 2026-422 du 29 mai 2026 et arrêtés des 19 et 29 mai 2026 ; pentes ≥ 20 %, bananeraies, vignes mères ; biocontrôle, bio, faible risque ; 20 m minimum des lieux habités. Aucune mention des bâtiments ni des biocides | Confirmé | https://agriculture.gouv.fr/protection-des-cultures-publication-des-textes-autorisant-lutilisation-de-drones-pour-lapplication (communiqué du 10/06/2026) |
| Certibiocide « désinfectants » : TP2, TP3, TP4 ; TP10 non concerné ; 7 h de formation, 5 ans, déclaration annuelle avant le 31 mars ; échéance du 1er janvier 2026 | Confirmé | https://draaf.paca.agriculture.gouv.fr/IMG/pdf/notice_explicative_certibiocide_mai_2025.pdf et https://www.ecologie.gouv.fr/politiques-publiques/produits-biocides |
| Marchandises dangereuses : certification AESA si risque élevé, sinon autorisation d'exploitation DSAC (donc pas de simple déclaration STS) | Confirmé | Guide DGAC catégorie Spécifique, édition 2, version 1.1 du 09/03/2026, § 6.4 : https://www.ecologie.gouv.fr/sites/default/files/documents/Guide_categorie_Specifique_0.pdf |

### 3.2 Changements et compléments à apporter

1. **Arrêté « Espace » modifié.** L'arrêté du 3 décembre 2020 a été modifié par un arrêté du 23 décembre 2025 (JO du 27/12/2025), en vigueur depuis le 1er janvier 2026 ; les articles 1 à 9 et 11 ont changé. L'article 5 interdit toujours le survol de l'espace public en agglomération en catégorie Ouverte, mais avec des exceptions, dont l'activité professionnelle de l'exploitant, renvoyée à l'article 6. https://www.legifrance.gouv.fr/loda/id/JORFTEXT000042635803 . regulation.md ne cite pas cette modification. Intérêt pour Drone Éclat : les vols de **diagnostic photo sans pulvérisation** en agglomération. Le détail des conditions (formation, accord du préfet) n'a pas pu être lu : la page du texte modificatif était inaccessible (https://www.legifrance.gouv.fr/jorf/id/JORFTEXT000053166739). Non vérifié.
2. **Sources DGAC plus récentes que celles citées.** Page catégorie Spécifique mise à jour le 13/07/2026 ; guide catégorie Spécifique édition 2 du 09/03/2026 ; guide SORA de février 2026 ; FAQ de juillet 2026 ; formulaire 208 intitulé « SORA 2.5 ». regulation.md cite les versions de 2025 et ne mentionne pas la version de la SORA. Liens : https://www.ecologie.gouv.fr/politiques-publiques/exploitation-drones-categorie-specifique , https://www.ecologie.gouv.fr/sites/default/files/documents/Guide_SORA.pdf , https://www.ecologie.gouv.fr/sites/default/files/documents/FAQ_Transition_europeenne_UAS.pdf . La décision AESA adoptant la SORA 2.5 (ED Decision 2025/018/R) n'a pas pu être lue : https://easa.europa.eu/en/document-library/agency-decisions/ed-decision-2025018r , non vérifié.
3. **« Interdiction d'épandage par voie aérienne ».** Le guide DGAC de mars 2026 cite cette interdiction, sans texte de référence, parmi les « règles générales de l'aviation » qui s'appliquent aux drones (§ 3, p. 12, et § 3.3, p. 13). regulation.md conclut qu'aucune interdiction générale ne vise les biocides. Les deux ne sont pas contradictoires, mais la DGAC ne distingue pas phytos et biocides dans cette phrase. **À ajouter comme question n° 1 à la DSAC** avant toute promesse de traitement par drone. https://www.ecologie.gouv.fr/sites/default/files/documents/Guide_categorie_Specifique_0.pdf
4. **Certibiocide et toitures : le doute est levé.** La notice ministérielle cite expressément les professionnels qui utilisent des produits algicides pour nettoyer façades et toitures parmi les cas soumis au certificat « désinfectants ». Il doit être détenu par le décideur (qui choisit le produit et le protocole) et par l'acquéreur ; l'applicateur qui suit le protocole d'un décideur certifié n'en a pas besoin. Le point 4 du § 7 de regulation.md passe d'incertitude « moyenne » à « faible ». https://draaf.paca.agriculture.gouv.fr/IMG/pdf/notice_explicative_certibiocide_mai_2025.pdf
5. **Drone captif.** Le guide DGAC traite la masse du moyen de retenue des aéronefs captifs dans le calcul de masse (§ 4, p. 16 ; la lecture automatisée indique qu'elle en est exclue : à relire sur le PDF), dispense les captifs du signalement électronique français (§ 11.1 a), et fixe la zone contrôlée au sol à la longueur de l'accroche + 5 m ; sans marquage de classe, les conditions de l'AMC1 de l'article 11 s'appliquent au câble (annexe 5, p. 82). Cela précise le point 5 du § 7. Reste à faire confirmer par la DSAC qu'un tuyau d'alimentation vaut « moyen de retenue ». Même guide.
6. **Déclaration en zone peuplée : précisions pratiques.** Sans réponse de la préfecture, le vol est réputé autorisé, sauf demande hors délai ; une plage de dates de plus de 7 jours doit être justifiée (guide, § 19.5, p. 55-56). En STS-01, un environnement est dit peuplé au-delà de 250 habitants/km², à vérifier sur le Géoportail (§ 4, p. 14-15). Même guide.
7. **Veille européenne.** L'AESA a publié l'Opinion n° 06/2026 (sûreté) : vérification d'identité à l'enregistrement, abaissement des seuils d'enregistrement, identification à distance dès 100 g. C'est une proposition, pas encore du droit applicable. https://www.easa.europa.eu/document-library/opinions/opinion-no-062026

### 3.3 Points restant non vérifiés

- Assurance obligatoire au titre du règlement (CE) 785/2004 à partir de 20 kg : ni la page DGAC ni le guide de mars 2026 ne le mentionnent ; la FAQ AESA n'a pas pu être lue. **Non vérifié**, à poser à un courtier aviation.
- Examen CATS : le guide de mars 2026 indique 40 questions, 75 % de réussite, validité 5 ans ; la page DGAC parle de 60 questions en 1 h 30. Divergence entre deux sources officielles : ne publier aucun chiffre sur le site.
- Base ANSES des autorisations de biocides et position de l'ANSES sur l'application par aéronef : non consultées pendant cette session.
- Qualification « marchandise dangereuse » d'un biocide dilué, encadrement préfectoral au titre du Code de la santé publique, compatibilité de l'étiquette avec une application par drone : toujours ouverts (points 1 à 3 du § 7 de regulation.md).
- Articles de codes cités « de mémoire » par regulation.md (L216-6 C. env., L1331-10 CSP, etc.) : toujours pas recoupés sur Légifrance.

### 3.4 Conséquence pour le site

Les formulations prudentes du § 5 de regulation.md restent valables. Tant que la DSAC n'a pas répondu sur l'épandage et les marchandises dangereuses, le site ne doit promettre par drone que le **nettoyage à l'eau**, et présenter le traitement anti-mousse « au cas par cas » (drone ou application au sol).

---

## 4. Email du domaine

### 4.1 Enregistrements DNS publics (lus le 30/11/2026 vers 08 h 50 UTC)

Service utilisé : DNS-over-HTTPS de Google, par exemple https://dns.google/resolve?name=drone-eclat.fr&type=MX . Le service Cloudflare n'a pas répondu. Aucune écriture, lecture seule.

**drone-eclat.fr**

| Enregistrement | Résultat | Lecture |
|---|---|---|
| NS | `apollo.dns-parking.com`, `athena.dns-parking.com` | Zone gérée chez Hostinger (contact SOA : `dns.hostinger.com`) |
| SOA | numéro de série `2026112601` | Suggère une dernière modification le 26/11/2026 (convention de date, non garantie) |
| MX | `mx1.hostinger.com` (priorité 5), `mx2.hostinger.com` (priorité 10) | Réception par Hostinger Mail |
| TXT (SPF) | `v=spf1 include:_spf.mail.hostinger.com ~all` | SPF Hostinger standard |
| DKIM `hostingermail-a._domainkey` | CNAME → `hostingermail-a.dkim.mail.hostinger.com` | Présent |
| DKIM `hostingermail-b._domainkey` | CNAME → `hostingermail-b.dkim.mail.hostinger.com` | Présent |
| DKIM `hostingermail-c._domainkey` | CNAME → `hostingermail-c.dkim.mail.hostinger.com` | Présent |
| DKIM `hostingermail1`, `default`, `google`, `resend` | NXDOMAIN | Absents |
| `_dmarc` | `v=DMARC1; p=none` | DMARC en simple observation, **sans adresse de rapport** (`rua`) |
| `send.drone-eclat.fr` (MX) | NXDOMAIN | Aucun sous-domaine d'envoi |
| `autodiscover` | CNAME → `autodiscover.mail.hostinger.com` | Configuration Hostinger |
| A (apex) et `www` | `2.57.91.91` ; `www` est un CNAME vers l'apex | Le site ne pointe pas vers Railway aujourd'hui (propriétaire de l'adresse IP non vérifié) |

Ces valeurs correspondent exactement à la configuration de référence de Hostinger Mail (MX, SPF, trois CNAME DKIM, DMARC `p=none`). https://www.hostinger.com/support/8671319-set-up-a-domain-for-hostinger-email-manually/

**Conclusion : la messagerie du domaine est Hostinger Mail, correctement authentifiée (SPF + DKIM), avec un DMARC minimal.** Non vérifiables depuis l'extérieur : l'existence de la boîte `contact@`, l'offre souscrite, le mot de passe.

**droneeclat.fr** (sans tiret) : NXDOMAIN, la réponse d'autorité vient directement de la zone `.fr` de l'AFNIC. https://dns.google/resolve?name=droneeclat.fr&type=NS . **Ce domaine n'est pas délégué** : ni site ni email. Cela ne prouve pas qu'il est libre à l'achat (à vérifier chez un registrar). Or `src/config/site.ts` l'utilise par défaut pour l'URL et l'email : à corriger, et envisager de l'acheter pour le rediriger.

### 4.2 Options d'envoi transactionnel pour contact@drone-eclat.fr

Tarifs relevés le 30/11/2026 sur les pages officielles (en dollars, hors taxes éventuelles).

| Option | Coût | Limites | Pour | Contre |
|---|---|---|---|---|
| SMTP Hostinger (boîte existante) | Inclus dans l'offre mail (offre réelle du client non vérifiée) | 1 000 envois/jour par boîte en Business Starter, 3 000 en Standard et Premium ; 100 destinataires par message. https://www.hostinger.com/support/4625828 | Aucun DNS à toucher, aucun nouveau fournisseur | Il faut le mot de passe de la boîte dans les variables Railway (le cahier des charges demande de ne pas le supposer disponible) ; pas d'API de statuts ni de webhooks documentés dans la page lue (non vérifié) ; envois automatiques et courrier humain partagent la même réputation |
| **Resend (API)** | Gratuit : 3 000 emails/mois, 100/jour. Pro : 20 $/mois pour 50 000. https://resend.com/pricing | 100/jour en gratuit | Déjà codé dans `src/app/api/devis/route.ts` ; statuts et journal ; région d'envoi Irlande | Données de compte stockées aux États-Unis quelle que soit la région : transfert hors UE à déclarer. https://resend.com/docs/dashboard/domains/regions |
| Brevo (API ou SMTP) | Gratuit : 300 emails/jour ; Starter à partir de 9 $/mois. https://www.brevo.com/fr/pricing/ et https://help.brevo.com/hc/en-us/articles/208580669 | 300/jour en gratuit | Transactionnel inclus dans toutes les offres | Tarif transactionnel par volume non affiché ; localisation des données non vérifiée ici |
| Postmark (API) | Gratuit : 100 emails/mois. Basic : 15 $/mois pour 10 000. https://postmarkapp.com/pricing | 100/mois en gratuit | Spécialiste du transactionnel | Payant dès le démarrage réel ; hébergement des données non vérifié |

Volume attendu : quelques dizaines d'emails par jour au plus (2 emails par demande de devis, puis devis, rappels, avis). Toutes les offres gratuites suffisent sauf Postmark.

### 4.3 Architecture recommandée (rien n'est appliqué)

1. **Réception et réponses humaines** : inchangées, boîte `contact@drone-eclat.fr` chez Hostinger (MX actuels).
2. **Envoi automatique** : API transactionnelle, **Resend en région Irlande (eu-west-1)**, puisque le code l'utilise déjà. Expéditeur `Drone Éclat <contact@drone-eclat.fr>`, en-tête `Reply-To: contact@drone-eclat.fr` : les réponses des clients arrivent dans la boîte Hostinger. Si le client refuse un stockage aux États-Unis, prendre Brevo après vérification de sa localisation, ou le SMTP Hostinger.
3. **Enregistrements DNS à AJOUTER** (avec autorisation écrite ; aucun enregistrement existant n'est modifié ni supprimé). Modèle documenté par Resend, valeurs exactes à copier depuis son tableau de bord : https://resend.com/docs/dashboard/domains/cloudflare

   | Type | Nom | Valeur |
   |---|---|---|
   | MX | `send.drone-eclat.fr` | serveur de retour fourni par Resend (du type `feedback-smtp.eu-west-1.amazonses.com`), priorité 10 |
   | TXT | `send.drone-eclat.fr` | `v=spf1 include:amazonses.com ~all` |
   | TXT | `resend._domainkey.drone-eclat.fr` | clé publique DKIM fournie par Resend |

   Le SPF et les MX de la racine (Hostinger) ne changent pas : le sous-domaine `send` ne sert qu'aux retours techniques, il n'y a donc pas de conflit ni de double SPF.
4. **Sous-domaine d'envoi** : Resend recommande d'envoyer depuis un sous-domaine pour isoler la réputation (https://resend.com/docs/dashboard/domains/introduction). Le client veut `contact@drone-eclat.fr` comme expéditeur : c'est compatible (seul le chemin de retour passe par `send.`). En revanche, **les campagnes de prospection du CRM ne doivent jamais partir du domaine principal** : prévoir un sous-domaine distinct (par exemple `prospection.drone-eclat.fr`) ou un autre domaine, pour ne pas dégrader la délivrabilité des devis.
5. **DMARC** : dans un second temps et avec autorisation, passer de `v=DMARC1; p=none` à une version avec adresse de rapport (`rua=mailto:...`), observer quelques semaines, puis durcir en `quarantine`.
6. **Secrets** : clé API uniquement dans les variables Railway (`RESEND_API_KEY`, `LEAD_FROM_EMAIL`, `LEAD_TO_EMAIL`, `LEAD_REPLY_TO`, déjà lues par le code). Aucun identifiant dans le dépôt.
7. **Tests** : en développement, utiliser le mode local existant (`LEAD_LOCAL_SINK=1`) ; aucun envoi réel avant accord.
8. **RGPD** : citer le fournisseur retenu dans la politique de confidentialité, avec le pays de stockage et les garanties de transfert (cadre applicable à vérifier par un juriste).

Accès à demander au client : accès au panneau DNS Hostinger (ou ajout des trois enregistrements par lui-même), création du compte Resend à son nom, confirmation que la boîte `contact@` existe et est relevée.

---

## 5. Coûts Railway (3 services + PostgreSQL)

### 5.1 Tarifs officiels relevés le 30/11/2026

Sources : https://railway.com/pricing et https://docs.railway.com/reference/pricing/plans

| Élément | Tarif |
|---|---|
| Offre Hobby | 5 $/mois, dont 5 $ d'usage inclus |
| Offre Pro | 20 $/mois, dont 20 $ d'usage inclus |
| Mémoire | 10 $ par Go et par mois |
| Processeur | 20 $ par vCPU et par mois |
| Volume (disque) | 0,15 $ par Go et par mois (la page de tarifs donne un prix à la seconde équivalant à environ 0,16 $) |
| Trafic sortant | 0,05 $ par Go |
| Limites Hobby | 5 Go de volume, 48 Go de RAM par service |

L'abonnement se déduit de l'usage : on paie le plus élevé des deux montants. Railway recommande l'offre Pro pour une application commerciale et peut ajouter la TVA selon le pays de facturation. https://docs.railway.com/reference/pricing/faqs . PostgreSQL n'a pas de tarif propre : c'est un service facturé à l'usage (mémoire, processeur, volume). Le prix par membre en offre Pro et la disponibilité des sauvegardes de volume par offre : non vérifiés.

### 5.2 Estimation mensuelle prudente

**Hypothèses de consommation moyenne (les miennes, à mesurer après une semaine de fonctionnement)** : services allumés en permanence, faible trafic.

| Service | Mémoire | Processeur | Disque | Coût estimé |
|---|---|---|---|---|
| Site vitrine (Next.js, racine du dépôt) | 0,5 Go | 0,10 vCPU | – | 7,00 $ |
| CRM (Next.js + tâches planifiées, `crm/`) | 0,6 Go | 0,15 vCPU | – | 9,00 $ |
| Dialer (Node, `dialer/`) | 0,25 Go | 0,05 vCPU | – | 3,50 $ |
| PostgreSQL | 0,4 Go | 0,05 vCPU | 2 Go | 5,30 $ |
| Trafic sortant | – | – | 10 Go | 0,50 $ |
| **Total usage** | | | | **≈ 25 $/mois** |

- Offre Hobby : environ **25 $/mois** (5 $ inclus + 20 $ de dépassement).
- Offre Pro : environ **25 $/mois** pour un seul membre (20 $ inclus + 5 $ de dépassement), avec des limites plus hautes.
- **Fourchette à retenir : 15 à 35 $/mois en production**, hors taxes. Un environnement de staging allumé en permanence peut presque doubler la facture : prévoir **30 à 60 $/mois** au total, ou n'allumer le staging qu'à la demande.
- Conversion en euros et TVA : non vérifiées (dépendent du taux de change et du pays de facturation).

Coûts annexes hors Railway : email transactionnel 0 $ au démarrage (§ 4.2), domaine et boîte Hostinger déjà payés (montants non vérifiés), Twilio à l'usage si le dialer est activé (tarifs non vérifiés), API Anthropic et Pappers si les fonctions du CRM sont activées (non vérifiés).

Aucune dépense n'a été engagée.

---

## 6. Sources inaccessibles pendant cette session

- https://annuaire-entreprises.data.gouv.fr/entreprise/988809703 (protection anti-robot)
- https://api-avis-situation-sirene.insee.fr/identification/pdf/98880970300016 (lecture automatisée refusée)
- https://www.pappers.fr/entreprise/988809703 , https://data.inpi.fr/entreprises/988809703 , societe.com (erreurs)
- https://www.legifrance.gouv.fr/jorf/id/JORFTEXT000053166739 (arrêté du 23/12/2025, texte modificatif)
- https://easa.europa.eu/en/document-library/agency-decisions/ed-decision-2025018r (erreur serveur)
- https://cloudflare-dns.com/dns-query (erreur) : seul dns.google a été utilisé
- Seconde moitié partielle du guide DGAC (document long, lu en deux passes)
