# 04 — Sécurité, DevOps, QA (Drone Éclat)

Audit défensif en lecture seule du dépôt `gabrielfettar/drone--clat` (branche `ecosysteme-v0.5`, dernier commit `ad2ed22`), fait le 30/11/2026.
Périmètre : site vitrine (racine), CRM (`crm/`), dialer (`dialer/`), intégration Google Sheets (`integrations/`).
Référence : PARTIES 18, 19 et 20 du cahier des charges.

Méthode : lecture du code, recherche de motifs, `npm audit --omit=dev` sur les trois `package-lock.json`. Aucun service en ligne n'a été contacté, aucun fichier suivi par git n'a été modifié par cet audit.

Limites à connaître :
- Les tests n'ont pas été exécutés (ni Playwright, ni `npm test` du CRM, ni celui du dialer). La partie 4 décrit ce qu'ils couvrent d'après leur code.
- La revue du CRM est complète pour l'authentification et le contrôle d'accès des 70 fichiers de routes ; elle est plus rapide sur la logique métier interne (`src/lib/`, environ 60 fichiers).
- `git status` montre `package.json` et `package-lock.json` de la racine modifiés à 09:46 (ajout de trois paquets `@fontsource`). Ce changement ne vient pas de cet audit ; il a été fait en parallèle par un autre intervenant.

---

## 1. Synthèse

| Gravité | Nombre | Résumé |
|---|---|---|
| Critique | 3 | Dépendances du CRM (Next.js 15.5.18, next-auth beta 25) avec failles critiques publiées ; un ADMIN peut se donner le rôle SUPER_ADMIN ; le hash du mot de passe est écrit dans le journal d'audit |
| Élevé | 9 | Fiche prospect lisible et modifiable sans cloisonnement ; route d'effacement qui supprime aussi le journal d'audit ; aucune limitation de débit sur la connexion au CRM ; sessions non révoquées ; dialer ouvert si aucun mot de passe ; anti force brute du dialer contournable ; aucune migration versionnée ; aucune sauvegarde ; aucune configuration Railway pour le site et le dialer |
| Moyen | 12 | En-têtes de sécurité absents (CRM, dialer), pas de CSP, jetons Google en clair, SSRF interne possible par la configuration des boîtes mail, etc. |
| Faible | 8 | Comparaisons de secrets non constantes, anti-spam contournable, etc. |

Points sains constatés (à conserver) :
- Aucun secret réel dans l'arbre ni dans les 20 commits de l'historique (branches `main` et `ecosysteme-v0.5`). Seuls des fichiers `.env.example` avec valeurs vides ou factices sont suivis. `.gitignore` exclut `.env*`, `.leads`, `data/`.
- Webhook dialer vers CRM signé en HMAC-SHA256 avec horodatage (fenêtre de 5 min) et comparaison à temps constant (`crm/src/lib/dialer-link.ts:18-25`, `dialer/lib/crm-link.js:16-23`).
- Webhooks Twilio vérifiés par signature (`dialer/server.js:42-45`), activé par défaut (`VALIDATE_TWILIO !== '0'`).
- Réception des devis par le CRM protégée par secret partagé et `timingSafeEqual` (`crm/src/app/api/inbound/devis/route.ts:13-18`), corps borné à 200 ko.
- Mots de passe des boîtes mail chiffrés en AES-256-GCM avec IV aléatoire (`crm/src/lib/mailbox.ts:47-55`), jamais renvoyés au navigateur (test `outreach.test.ts:141`).
- Mots de passe utilisateurs hachés avec bcrypt (coût 10 à 12).
- Téléversement du site : type vérifié par signature binaire, 5 fichiers de 8 Mo maximum, nom de fichier nettoyé, rien n'est écrit sur disque en production (`src/lib/files.ts`).
- Pas d'injection SQL : les deux requêtes brutes utilisent des paramètres positionnels (`crm/src/app/api/leads/search/route.ts:49`, `crm/src/lib/stats.ts:110`). Aucun `dangerouslySetInnerHTML` dans le CRM ; celui du site échappe `<` (`src/components/ui/JsonLd.tsx`).
- Jeton de suivi d'ouverture d'e-mail signé en HMAC (`crm/src/lib/email-tracking.ts`).
- OAuth Google : paramètre `state` aléatoire vérifié contre un cookie `httpOnly` (`crm/src/app/api/google/connect/route.ts`, `callback/route.ts:30`).

---

## 2. Contrôle d'accès des routes d'API du CRM

Le middleware (`crm/src/middleware.ts`) exige une session pour tout sauf la liste `PUBLIC_PATHS` (ligne 4) et renvoie le rôle FIELD vers `/mes-chantiers` et `/api/my`. Chaque route refait ensuite son propre contrôle.

### 2.1 Routes sans session (volontairement publiques)

| Route | Protection | Avis |
|---|---|---|
| `api/auth/[...nextauth]` | Auth.js | Normal. Aucune limitation de débit (voir E3) |
| `api/health` | aucune | Normal, mais ne teste pas la base |
| `api/email-open/[token]` | jeton HMAC | Correct |
| `api/inbound/devis` | secret partagé, temps constant | Correct |
| `api/dialer/webhook` | HMAC + horodatage | Correct |
| `api/sequences/run`, `api/sequences/warmup` | en-tête `x-run-secret` comparé avec `!==` | Fonctionne, comparaison non constante (F1) |

### 2.2 Routes qui vérifient la session mais PAS le rôle

Tout utilisateur connecté non FIELD (y compris `VIEW_ONLY`, « lecture seule ») peut les appeler :

| Route | Méthode | Effet | Fichier:ligne |
|---|---|---|---|
| `api/leads/[id]` | GET | Lit la fiche complète (activités, appels, tâches, opportunités) de n'importe quel prospect, sans le filtre `ownerId` appliqué au rôle SALES ailleurs | `leads/[id]/route.ts:9-27` |
| `api/leads/[id]/activities` | POST | Écrit une activité sur n'importe quel prospect ; `type` et `title` non validés | `leads/[id]/activities/route.ts:6-25` |
| `api/inbox/ingest` | POST | Lance la synchronisation des boîtes, l'ingestion et, avec `{full:true}`, la remise à zéro des points de contrôle | `inbox/ingest/route.ts:17-22` |
| `api/inbox/[id]/convert` | POST | Convertit un e-mail en prospect, sans vérifier que le message appartient à l'utilisateur | `inbox/[id]/convert/route.ts:11-14` |
| `api/attachments/[id]` | GET | Télécharge n'importe quelle pièce jointe reçue, par identifiant, sans vérifier le propriétaire de la boîte | `attachments/[id]/route.ts:8-10` |
| `api/companies` | GET | Liste des entreprises | `companies/route.ts:9-11` |
| `api/companies/search` | GET | Recherche d'entreprises | `companies/search/route.ts:6-7` |
| `api/campaigns` | GET | Liste des campagnes | `campaigns/route.ts:8-11` |
| `api/leads/facets` | GET | Listes de valeurs (villes, régions) | `leads/facets/route.ts:5-7` |
| `api/notifications` | GET | 15 dernières demandes entrantes | `notifications/route.ts:7-8` |
| `api/google/connect`, `api/google/callback` | GET | Relie le compte Google de l'utilisateur | acceptable (action sur soi-même) |

### 2.3 Routes qui vérifient le rôle mais pas l'appartenance de l'objet

| Route | Problème | Fichier:ligne |
|---|---|---|
| `api/leads/[id]` PATCH | `data: body` : le corps JSON est passé tel quel à Prisma (affectation en masse : `ownerId`, `status`, tout champ), sans filtre `ownerId` pour SALES | `leads/[id]/route.ts:36,55` |
| `api/leads/[id]/status` PATCH | Pas de filtre `ownerId` pour SALES | `leads/[id]/status/route.ts:22` |
| `api/tasks/[id]` PATCH, DELETE | Toute personne avec `task.write` modifie ou supprime la tâche de n'importe qui ; `status` et `priority` non validés | `tasks/[id]/route.ts:25,36` |
| `api/deals/[id]` PATCH, DELETE | DELETE contrôlé par `deal.write` alors que la permission `deal.delete` (ADMIN) existe dans `permissions.ts:28` et n'est jamais utilisée | `deals/[id]/route.ts:53` |
| `api/users`, `api/users/[id]` | Rôle non validé, voir C2 | `users/route.ts:48`, `users/[id]/route.ts:22` |

### 2.4 Routes correctement contrôlées

Session + rôle (+ appartenance quand c'est pertinent) : `admin/*` (ADMIN ou SUPER_ADMIN), `appointments/*`, `calls`, `deals` (POST, stage), `dialer/batches`, `google/calendar`, `inbox/[id]` (draft, reply, PATCH), `inbox/analyze`, `inbox/sync`, `interventions/*`, `leads` (GET, POST), `leads/[id]/{adjacent,contact,follow-ups,linkedin,pipeline,property}`, `leads/import`, `leads/linkedin-export`, `leads/search`, `my/interventions/[id]` (limité aux chantiers assignés), `outreach/accounts/*` (limité au propriétaire), `sequences/*` (via `campaignActor()` ou `ownerId`), `tasks` (POST), `team/*`.

Remarque : les routes récentes utilisent `apiBody()` (`crm/src/lib/api-helpers.ts:11-28`), qui impose JSON, borne la taille et refuse une autre origine. Les routes anciennes (`users`, `leads`, `deals`, `tasks`, `calls`, `admin/wipe`) lisent `req.json()` directement, sans contrôle d'origine ni de taille ; elles ne sont protégées contre le CSRF que par le cookie `SameSite=Lax` d'Auth.js.

---

## 3. Résultats de `npm audit --omit=dev`

| Application | Critique | Élevé | Moyen | Faible |
|---|---|---|---|---|
| Site (racine) | 0 | 2 | 1 | 0 |
| CRM (`crm/`) | 4 | 6 | 7 | 1 |
| Dialer (`dialer/`) | 0 | 0 | 0 | 0 |

### CRM, critiques
- `next` 15.5.18 (version figée dans `crm/package.json:57`). Avis critiques : exécution de code à distance sans authentification dans l'API d'optimisation d'images avec des fichiers SVG (GHSA-2464-fhr4-w9xw) et AVIF (GHSA-2xp9-vwfh-vxw4), et sur serveurs Windows (GHSA-p293-qw3h-jr36, non applicable à Railway). Plusieurs avis élevés (déni de service et SSRF dans les Server Actions). Correctif sans changement majeur : `next` 15.5.29, la version déjà utilisée par le site.
- `next-auth` 5.0.0-beta.25 (figée, `crm/package.json:58`) et `@auth/core` : GHSA-8fpg-xm3f-6cx3 (une erreur de configuration peut faire passer les contrôles du type « l'objet auth existe », ce qui est exactement la forme du test de `crm/src/middleware.ts:14`, `if (!req.auth)`), GHSA-7rqj-j65f-68wh (normalisation d'e-mail, concerne le fournisseur e-mail, non utilisé ici). Correctif : 5.0.0-beta.32.
- `@auth/prisma-adapter` ≤ 2.11.2 : hérite de `@auth/core`. Correctif disponible.

### CRM, élevés
- `xlsx` 0.18.5 : pollution de prototype (GHSA-4r6h-8v6p-xvw6) et ReDoS (GHSA-5pgg-2g8v-p4x9). Aucun correctif sur npm. Utilisé uniquement dans le navigateur (`crm/src/app/(app)/leads/import/import-client.tsx:14`), sur un fichier choisi par l'utilisateur : risque réel limité. Remplacer par le paquet officiel SheetJS (CDN) ou `exceljs`.
- `zod` < 4.6.6 : épuisement mémoire sur collections surdimensionnées (GHSA-mrhx-c7xc-m3w5). Correctif = passage à zod 4 (changement majeur).
- `sharp`, `postcss`, `nanoid`, `source-map-js` : dépendances indirectes, corrigées par la montée de `next` ou `npm audit fix`.

### Site, élevés
- `zod` < 4.6.6 (même avis). Le site valide des champs bornés (`src/lib/lead.ts`), exposition faible.
- `postcss` ≤ 8.5.22 (indirect via `next`) : lecture de fichiers `.map` par `sourceMappingURL`. Concerne la compilation, pas l'exécution. `npm audit` ne propose que `next` 16 (changement majeur).

---

## 4. Constats détaillés et corrections, par priorité

### CRITIQUE

**C1. Dépendances du CRM avec failles critiques publiées**
- Fichier : `crm/package.json:57-58` (`next` 15.5.18, `next-auth` 5.0.0-beta.25).
- Risque : exécution de code à distance sans authentification via l'optimisation d'images de Next.js ; contournement possible des contrôles de session.
- Correctif : `next` 15.5.29, `next-auth` 5.0.0-beta.32, `@auth/prisma-adapter` à jour, puis `npm audit fix`. Rejouer `npm test`, `tsc`, `next build`. À faire avant toute mise en ligne du CRM.

**C2. Élévation de privilèges ADMIN vers SUPER_ADMIN**
- Fichiers : `crm/src/app/api/users/[id]/route.ts:22` (`data.role = body.role`, aucune validation), `crm/src/app/api/users/route.ts:48` (`role: body.role`).
- Risque : la permission `user.write` est donnée à ADMIN (`permissions.ts:54`). Un ADMIN peut donc se donner le rôle SUPER_ADMIN, changer le mot de passe du SUPER_ADMIN (ligne 24-29) ou créer un compte SUPER_ADMIN, puis appeler `api/admin/wipe`. La séparation ADMIN / SUPER_ADMIN n'existe pas réellement.
- Correctif : schéma zod strict (e-mail normalisé, rôle dans une liste), interdire d'attribuer un rôle supérieur ou égal au sien, interdire de modifier un compte de rang supérieur, interdire de se modifier soi-même, utiliser `apiBody()`.

**C3. Hash du mot de passe écrit dans le journal d'audit**
- Fichier : `crm/src/app/api/users/[id]/route.ts:28` puis `:38` (`metadata: data`, où `data.hashedPassword` vient d'être renseigné).
- Risque : à chaque changement de mot de passe, le hash bcrypt est copié dans `AuditLog.metadata`. La page `/admin/audit` affiche les 200 premiers caractères de ce JSON (`crm/src/app/(app)/admin/audit/page.tsx:69`) à tout ADMIN. Un hash bcrypt de coût 10 se casse hors ligne si le mot de passe est faible (minimum actuel : 8 caractères).
- Correctif : ne journaliser que les noms des champs modifiés, comme le fait déjà `team/[id]/route.ts:30`. Purger les entrées `user.update` existantes qui contiennent `hashedPassword`. Même défaut de principe dans `leads/[id]/route.ts:78` (`metadata: body`).

### ÉLEVÉ

**E1. Fiche prospect : lecture et écriture sans cloisonnement, affectation en masse**
- Fichier : `crm/src/app/api/leads/[id]/route.ts:9-27` (GET sans rôle), `:36,55` (PATCH `data: body`).
- Risque : un commercial lit et modifie les prospects des autres ; un compte « lecture seule » lit toutes les fiches ; n'importe quel champ du modèle peut être écrasé.
- Correctif : `can(role, "lead.read.assigned")` + filtre `ownerId` pour SALES sur GET, PATCH et `status` ; schéma zod avec liste blanche de champs.

**E2. Route d'effacement total : supprime aussi le journal d'audit**
- Fichier : `crm/src/app/api/admin/wipe/route.ts:52` (`prisma.auditLog.deleteMany({})`), confirmation réduite à `{confirm:"WIPE"}` (ligne 33).
- Risque : une seule requête efface prospects, entreprises, opportunités, appels, tâches, campagnes et l'historique d'audit, sans trace antérieure ni sauvegarde. Contraire à la PARTIE 18 (journal des opérations sensibles) et à l'interdiction de supprimer des données. Atteignable par un ADMIN via C2.
- Correctif : retirer la route du build de production (ou la conditionner à une variable `ALLOW_WIPE=1` absente en production), ne jamais vider `AuditLog`, exiger la ressaisie du mot de passe, utiliser `apiBody()`.

**E3. Aucune limitation de débit ni verrouillage sur la connexion au CRM**
- Fichier : `crm/src/lib/auth.ts:45-66` (aucun compteur d'échecs ; aucune occurrence de limitation de débit dans `crm/src`).
- Risque : force brute illimitée sur `/api/auth/callback/credentials`, avec des mots de passe de 8 caractères minimum sans règle de complexité (`users/route.ts:35`).
- Correctif : limiter par IP et par e-mail (table PostgreSQL ou Redis), délai croissant, journaliser les échecs dans `AuditLog`, minimum 12 caractères, idéalement double authentification pour ADMIN et SUPER_ADMIN.

**E4. Sessions non révocables**
- Fichier : `crm/src/lib/auth.ts:34` (`strategy: "jwt"`), `:72-78` (rôle copié dans le jeton à la connexion, jamais relu).
- Risque : un compte désactivé (`isActive: false`) ou rétrogradé garde son accès et son ancien rôle jusqu'à l'expiration du jeton (30 jours par défaut, aucune durée configurée). Un prestataire terrain remercié conserve l'accès à ses chantiers.
- Correctif : dans le callback `jwt`, relire `isActive` et `role` en base (ou stocker une version de session), fixer `session.maxAge` à 8-12 h pour les rôles d'administration.

**E5. Dialer ouvert à tous si aucun mot de passe n'est défini**
- Fichier : `dialer/server.js:133` (`open = users.every(u => !u.password)`), `:148` (tout visiteur devient `users[0]`), `:312` (simple avertissement au démarrage).
- Risque : avec une variable `USERS` sans mots de passe, n'importe qui sur Internet peut lancer des appels Twilio facturés, exporter tous les contacts (`/api/sauvegarde.json`, ligne 248) et supprimer des listes.
- Correctif : refuser de démarrer en production sans mot de passe pour chaque utilisateur.

**E6. Dialer : anti force brute contournable, mots de passe en clair**
- Fichier : `dialer/server.js:24` (`trust proxy` à `true`), `:137` (`req.ip` sert de clé), `:140` et `:157` (comparaison `!==` avec le mot de passe en clair issu de `USERS`).
- Risque : avec `trust proxy: true`, Express prend la première adresse de `X-Forwarded-For`, que le client choisit ; le blocage « 8 échecs en 15 min » se contourne en changeant cet en-tête. L'authentification Basic (ligne 152-158) n'a aucun compteur d'échecs. Les mots de passe ne sont pas hachés.
- Correctif : `trust proxy` à `1`, compteur aussi par identifiant, appliquer le compteur à l'authentification Basic, stocker des hash (scrypt ou bcrypt) dans `USERS`, comparaison à temps constant.

**E7. Pas de migrations versionnées : `prisma db push` à chaque démarrage**
- Fichiers : `crm/railway.json:8` (`node scripts/db-sync.mjs && …`), `crm/scripts/db-sync.mjs:8,28`, absence de dossier `crm/prisma/migrations/`.
- Analyse : le script est prudent (il s'arrête sur tout avertissement autre qu'une contrainte d'unicité), donc pas de perte silencieuse de colonne. Mais : aucun historique de schéma, aucun retour arrière possible, pas de migration de données, le staging et la production peuvent diverger, et le repli `--accept-data-loss` dépend d'une analyse du texte de sortie de Prisma (fragile si le format change). Un changement de schéma « à décision manuelle » bloque le déploiement sans procédure écrite.
- Correctif : `prisma migrate dev` pour créer une migration initiale, `prisma migrate deploy` au démarrage (le script `db:deploy` existe déjà, `crm/package.json`), sauvegarde avant chaque migration.

**E8. Aucune sauvegarde ni procédure de restauration**
- Constat : aucune mention de sauvegarde PostgreSQL dans `crm/README.md`, `docs/deployment.md` ni `crm/railway.json`. Pour le dialer, seule indication : « à sauvegarder de temps en temps » (`dialer/LISEZ-MOI.md:143`) et un export manuel (`/api/sauvegarde.json`).
- Risque : perte totale des données client en cas d'erreur (voir E2) ou d'incident. Exigé par les PARTIES 18 et 20.
- Correctif : sauvegardes PostgreSQL planifiées (sauvegardes Railway ou `pg_dump` chiffré vers un stockage externe), copie du volume du dialer, test de restauration documenté sur le staging.

**E9. Configuration Railway absente pour le site et le dialer**
- Constat : seul `crm/railway.json` existe. Pas de `railway.json` à la racine ni dans `dialer/`. `docs/deployment.md` décrit un déploiement sur Vercel, alors que `README.md:35-40` et `crm/.env.example:22` parlent de Railway.
- Risque : pas de health check déclaré pour deux services sur trois, pas de politique de redémarrage, documentation contradictoire.
- Correctif : voir partie 5.

### MOYEN

**M1. Aucun en-tête de sécurité sur le CRM et le dialer ; pas de CSP sur le site**
- `crm/next.config.js` : pas de fonction `headers()`. `dialer/server.js` : pas de `helmet` ni d'en-têtes. `next.config.mjs:2-8` (site) : en-têtes présents mais sans `Content-Security-Policy` (déjà noté P2 dans `docs/testing.md`).
- Correctif : HSTS, `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy` et une CSP sur les trois ; `helmet` pour le dialer.

**M2. Jetons Google stockés en clair**
- `crm/prisma/schema.prisma:51-52` (`googleRefreshToken`, `googleAccessToken`), écrits sans chiffrement dans `crm/src/app/api/google/callback/route.ts:43-44`.
- Correctif : réutiliser `encryptSecret()` de `mailbox.ts`.

**M3. Chiffrement des boîtes mail : repli silencieux en clair et clé partagée**
- `crm/src/lib/mailbox.ts:43` (clé = `OUTREACH_ENCRYPTION_KEY` ou, à défaut, `AUTH_SECRET`), `:49` (sans clé, la valeur est stockée telle quelle), `:58` (une valeur sans préfixe est lue comme du clair).
- Risque : changer `AUTH_SECRET` rend toutes les boîtes illisibles ; sans aucune des deux variables, les mots de passe sont en clair sans avertissement.
- Correctif : rendre `OUTREACH_ENCRYPTION_KEY` obligatoire en production et refuser d'enregistrer sans clé ; documenter la rotation.

**M4. SSRF interne par la configuration SMTP/IMAP**
- `crm/src/lib/mailbox-schema.ts:3,7-8,14-15` : hôte libre (200 caractères) et port libre de 1 à 65535, utilisés par `outreach/accounts/[id]/check` et `send-test`.
- Risque : un utilisateur SALES ou OPERATOR peut faire ouvrir au serveur des connexions vers le réseau privé Railway (par exemple `postgres.railway.internal:5432`) et s'en servir pour sonder des ports. Exploitation limitée aux comptes connectés.
- Correctif : refuser les adresses privées, de bouclage et `*.railway.internal` après résolution DNS ; limiter les ports à 25, 465, 587, 993, 143.

**M5. Le site prend l'adresse IP dans un en-tête fourni par le client**
- `src/app/api/devis/route.ts:105` (première valeur de `X-Forwarded-For`) ; limiteur en mémoire (`src/lib/rate-limit.ts`).
- Risque : selon le comportement du proxy Railway (à vérifier), un robot peut changer l'en-tête à chaque requête et contourner la limite de 5 demandes par 10 min. Le compteur repart à zéro à chaque redémarrage.
- Correctif : utiliser l'adresse ajoutée par le proxy (dernière valeur ou `X-Real-IP`), ajouter une limite globale, envisager Cloudflare Turnstile.

**M6. Taille d'envoi du formulaire contrôlée seulement par `Content-Length`**
- `src/app/api/devis/route.ts:108-109`, puis `req.formData()` (ligne 112) charge tout en mémoire.
- Risque : un envoi sans `Content-Length` (transfert par morceaux) n'est pas borné avant lecture : consommation mémoire.
- Correctif : lecture bornée du flux, comme `apiBody()` côté CRM.

**M7. Health check du CRM qui ne teste rien**
- `crm/src/app/api/health/route.ts:6-11` renvoie toujours `ok`, sans requête à la base.
- Correctif : `SELECT 1` avec délai court, code 503 en cas d'échec.

**M8. Journal d'audit incomplet et effaçable**
- `crm/src/lib/audit.ts:19-21` ignore silencieusement les échecs d'écriture. Non journalisés : connexions réussies ou échouées, création, modification et suppression de boîtes mail (`outreach/accounts/*`), suppression de tâches, exports. Effaçable par E2.
- Correctif : journaliser ces actions, consigner l'adresse IP, rendre la table en ajout seul.

**M9. Pièces jointes d'e-mails servies avec le type déclaré par l'expéditeur**
- `crm/src/app/api/attachments/[id]/route.ts:14`. Atténué par `Content-Disposition: attachment`. Ajouter `X-Content-Type-Options: nosniff` et forcer `application/octet-stream` hors liste blanche. Voir aussi le défaut d'appartenance (partie 2.2).

**M10. Secret de session du dialer dérivé du jeton Twilio ; clé d'API Twilio en clair sur disque**
- `dialer/server.js:115` (secret = SHA-256 du `TWILIO_AUTH_TOKEN`), `:290` (`twilio.json` contient `apiKeySecret`). Cookie valable 30 jours sans révocation (ligne 117).
- Correctif : variable `SESSION_SECRET` dédiée, durée de session réduite.

**M11. Dialer : pas de rôles, export complet pour tout utilisateur**
- `dialer/server.js:202` (réglages), `:220` et `:236` (suppression de listes et de contacts), `:248` (export de toute la base) accessibles à tout compte connecté, sans journal.
- Correctif : réserver export, suppression et réglages à un rôle administrateur.

**M12. Message d'erreur interne renvoyé au client**
- `crm/src/app/api/leads/search/route.ts:70-73` renvoie `error.message` (détails Prisma ou SQL). `crm/src/app/api/leads/import/route.ts:64` renvoie `String(e)`.
- Correctif : message générique, détail dans les logs serveur.

### FAIBLE

- **F1.** Comparaisons de secrets non constantes : `crm/src/app/api/sequences/run/route.ts:9`, `integrations/google-sheets/Code.gs:27`, `dialer/server.js:140,157`. Utiliser `timingSafeEqual`.
- **F2.** Anti-spam du site contournable : l'horodatage `_t` vient du client (`src/app/api/devis/route.ts:115-116`) ; un robot envoie une date ancienne. Le champ piège reste utile. Signer l'horodatage côté serveur ou ajouter Turnstile.
- **F3.** Référence de devis générée avec `Math.random()` (`src/app/api/devis/route.ts:15`) : 4 caractères, collisions possibles. Utiliser `crypto.randomUUID()`.
- **F4.** Le site envoie le secret Google Sheets dans le corps JSON avec `redirect: 'follow'` (`src/app/api/devis/route.ts:41-49`). Contrainte d'Apps Script ; à faire tourner régulièrement.
- **F5.** `crm/.env.example:26` conseille de partager le Google Sheet des demandes en « lecteur avec le lien », alors que le code le lit avec le jeton Google de l'utilisateur (`crm/src/lib/lead-ingest.ts:388-396`). Un partage par lien exposerait des données personnelles ; corriger le commentaire et restreindre le partage.
- **F6.** Photos transmises sans réencodage (`src/lib/files.ts:24-28`) : métadonnées EXIF (position GPS) conservées. Réencoder avec `sharp` si souhaité.
- **F7.** `dialer/server.js:145` : déconnexion par GET (CSRF de déconnexion, sans gravité).
- **F8.** Page de connexion du CRM en anglais avec la mention « Enterprise security » (`crm/src/app/login/page.tsx:41`) : promesse à aligner sur la réalité après corrections.

---

## 5. Préparation Railway (PARTIE 20)

| Élément | Site (racine) | CRM (`crm/`) | Dialer (`dialer/`) |
|---|---|---|---|
| `railway.json` | Absent | Présent (Nixpacks, health check, redémarrage sur échec) | Absent |
| Dockerfile | Absent (Nixpacks suffit) | Absent | Absent |
| Health check | Aucune route dédiée | `/api/health`, ne teste pas la base (M7) | `/healthz` existe (`server.js:98`) mais non déclaré à Railway |
| Variables documentées | `.env.example` complet | `crm/.env.example` complet | `dialer/.env.example` : manquent `DATA_DIR`, `APP_PASSWORD`, `CALLER_ID`, `AGENT_NAME` (lus dans `server.js:11,299`) |
| Version de Node fixée | Non (`engines` absent) | Non | Oui (`>=20`) |
| Migrations | Sans objet | `db push` au démarrage (E7) | Sans objet (fichiers JSON) |
| Stockage | Rien sur disque en production (`.leads/` réservé au développement, `route.ts:93`) | Pièces jointes en base (`MailAttachment`), rien sur disque | Fichiers JSON dans `DATA_DIR` : volume Railway `/data` obligatoire, documenté (`LISEZ-MOI.md:130`) |
| Sauvegardes | Sans objet | Non prévues (E8) | Manuelles seulement |
| Logs | `console.info` sans donnée personnelle (`route.ts:139`) | `console.error`, pas de format structuré | `console.log` ; le journal d'erreur du lien CRM contient 200 caractères de l'événement (`crm-link.js:43`) |
| Monitoring / alertes | Aucun | Aucun | Aucun |
| Staging | Seule `NEXT_PUBLIC_NOINDEX` est prévue | Rien | Rien |
| Domaine / HTTPS | HSTS posé ; documentation orientée Vercel | `trustHost: true`, cookie sécurisé en production | Cookie `Secure` si `req.secure` |
| Coûts mensuels | Non évalués | Non évalués | Non évalués (Twilio compris) |
| Plan de restauration / retour arrière | Absent | Absent | Absent |

`prisma db push` au démarrage est-il sûr ? Partiellement. Le script refuse les changements destructifs, donc pas de perte silencieuse. Il reste inadapté à la production : pas d'historique, pas de retour arrière, blocage du déploiement sans procédure, analyse fragile du texte de sortie. Voir E7.

Autres points de démarrage du CRM :
- `npm run db:seed:if-empty` s'exécute à chaque démarrage (`crm/railway.json:8`) avec `ADMIN_PASSWORD` et `TEAM_PASSWORD` laissés en variables d'environnement. Le commentaire de `prisma/seed.ts:11` dit « à changer à la 1re connexion », mais aucune route ne permet à un utilisateur de changer son propre mot de passe, et rien ne l'y oblige. À créer, puis retirer ces variables après le premier démarrage.
- L'ordonnanceur intégré (toutes les 10 min) utilise un verrou en base (`crm/src/lib/scheduler.ts:15-16`) : sûr avec plusieurs instances. Sur le staging, mettre `OUTREACH_SCHEDULER=off` pour ne pas envoyer d'e-mails réels.
- Le limiteur du site et le compteur d'échecs du dialer sont en mémoire : une seule instance par service.

### Ce qui manque, à produire
1. `railway.json` pour le site et pour le dialer (health check `/healthz`, politique de redémarrage), route de santé pour le site.
2. Mise à jour de `docs/deployment.md` (Railway, trois services + PostgreSQL, *Watch Paths*, domaines, HTTPS).
3. Migrations Prisma versionnées et `prisma migrate deploy`.
4. Sauvegardes PostgreSQL et du volume du dialer, procédure de restauration testée, plan de retour arrière.
5. Environnement de staging : projet ou environnement Railway séparé, base distincte, `NEXT_PUBLIC_NOINDEX=1`, `OUTREACH_SCHEDULER=off`, secrets distincts, aucune donnée réelle.
6. Monitoring : sonde externe sur les trois health checks, alerte en cas d'échec de déploiement, suivi des erreurs (Sentry ou équivalent).
7. Tableau des variables par service et par environnement, avec génération et rotation des secrets (`AUTH_SECRET`, `OUTREACH_ENCRYPTION_KEY`, `CRM_INBOUND_SECRET`, `CRM_DIALER_SECRET`, `OUTREACH_RUN_SECRET`, `SESSION_SECRET` à créer).
8. Estimation des coûts mensuels (Railway, PostgreSQL, volume, Twilio, Resend, API Anthropic, Pappers).
9. Version de Node fixée (`engines`) pour le site et le CRM.

---

## 6. État des tests (PARTIE 19)

### Ce qui existe

**Site, Playwright** (`tests/site.spec.ts` 55 lignes, `tests/widgets.spec.ts` 144 lignes), deux projets : bureau 1440 px et mobile Pixel 7 (`playwright.config.ts:14-15`).
- Chaque page : code 200, un seul H1, titre, description, canonical, pas de débordement horizontal, pas d'erreur JavaScript.
- Page 404, validité des liens internes, robots.txt, sitemap, llms.txt, JSON-LD.
- Menu mobile (piège du focus, Échap), sous-menu, FAQ, avant/après au clavier, pages villes, vérificateur de zone (API simulée), galerie.
- Estimateur en 3 étapes avec envoi réel d'une photo (stockage local `.leads/`).
- API devis : rejet d'un faux fichier image et des champs invalides, limitation de débit.

**CRM, tests unitaires** (`node --test` via `tsx`, 445 lignes, 3 fichiers) : uniquement des fonctions pures de `src/lib/`.
- `dialer-link.test.ts` : signature HMAC (valide, corps modifié, mauvais secret, horodatage ancien), correspondance des issues d'appel.
- `outreach.test.ts` : signaux d'ouverture, rebonds, réponses automatiques, échappement HTML des campagnes, lien campagne testée et validée, jeton de suivi signé, chiffrement des mots de passe de boîtes mail, quotas de préchauffage, plages horaires, exclusion des désinscrits.
- `integrations.test.ts` : noms d'entreprises, transcriptions, LinkedIn, valorisation sans prix inventé, distance, type de client, validation d'un chantier et d'un profil terrain.

**Dialer** (`test/simulation.js`, 275 lignes, script d'assertions avec faux client Twilio) : numéros, import CSV, moteur d'appels (répondeur, humain, abandon, annulation), agenda et statistiques, connexion (mauvais mot de passe, cookie falsifié refusé), jeton du casque, TwiML, verrou de session. `test/demo.js` est une démonstration, pas un test.

Aucune intégration continue : pas de dossier `.github/`, les tests ne tournent que manuellement.

### Écarts par rapport à la PARTIE 19

| Exigence | État |
|---|---|
| Unitaires | Partiel : CRM (bibliothèques) et dialer. Aucun pour le site (`lead.ts`, `files.ts`, `rate-limit.ts` testés seulement de bout en bout) |
| Intégration | Absent : aucune route du CRM testée avec une base |
| End-to-end | Site uniquement. Aucun pour le CRM (connexion, prospect, pipeline, chantier, « Mes chantiers ») ni pour l'interface du dialer |
| API | Site : `/api/devis`. CRM : 0 route sur 70 (seule `email-open` est appelée directement). Chaîne site → `/api/inbound/devis` → fiche non testée |
| Permissions | Absent. Aucun test par rôle (SALES, VIEW_ONLY, FIELD, ADMIN) : les défauts C2, E1 et la partie 2.2 n'auraient pas échappé à une matrice de permissions |
| Formulaires | Site : estimateur couvert. CRM : aucun |
| E-mails | Logique de campagne couverte en unitaire. Envoi réel (Resend, SMTP), e-mail de demande de devis et réception IMAP non testés |
| PDF | Absent (le CRM embarque `@pdf-lib/fontkit` ; aucun test de génération) |
| CRM | Bibliothèques seulement |
| Planning | Validation d'un chantier seulement ; agenda Google, affectation d'équipe et calendrier non testés |
| Responsive | 2 largeurs automatisées (1440 et Pixel 7, environ 412 px). Les 7 largeurs demandées (375, 390, 430, 768, 1024, 1440, 1920) ne sont pas dans la configuration. `docs/testing.md` mentionne une matrice de 10 largeurs faite à la main, sans 430, non rejouable |
| SEO | Couvert pour le site |
| Performance | Mesures Lighthouse manuelles dans `docs/testing.md` ; aucun budget automatisé |
| Erreurs de console | Erreurs JavaScript contrôlées page par page sur le site ; rien pour le CRM et le dialer |
| Chaque bouton fonctionne | Non vérifié de façon systématique |
| Aucune donnée fictive en production | Non contrôlé par un test. `crm/prisma/seed.ts` ne crée que des comptes issus de variables (correct). En revanche le tableau de bord du CRM affiche des données fictives quand les statistiques réelles sont indisponibles ou la base vide (`crm/src/app/(app)/dashboard/page.tsx:28-29,308-367`, `crm/src/lib/demo-stats.ts`), signalées « de démonstration » : contraire à l'exigence, à remplacer par un état vide |
| Rapport QA | `docs/testing.md` pour le site seulement |
| Sécurité | Aucun test de non-régression (signature refusée, 401/403, limitation de débit de connexion) hors signature du dialer |

---

## 7. Ordre de correction recommandé

Avant toute mise en ligne du CRM :
1. C1 : monter `next` et `next-auth`, `npm audit fix`.
2. C2 et C3 : valider les rôles, ne plus journaliser le hash, purger les entrées existantes.
3. E1, parties 2.2 et 2.3 : cloisonnement et rôles sur les routes listées.
4. E2 : neutraliser `admin/wipe` en production.
5. E3 et E4 : limitation de débit de connexion, révocation des sessions.
6. E7 et E8 : migrations versionnées, sauvegardes et restauration testée.

Avant la mise en ligne du dialer : E5, E6, M10, M11, `railway.json`.

Avant la mise en ligne du site : M5, M6, CSP (M1), `railway.json` et documentation Railway (E9).

Ensuite : M2 à M4, M7 à M9, M12, constats faibles, puis tests de permissions et tests de bout en bout du CRM, largeurs d'écran manquantes, intégration continue.
