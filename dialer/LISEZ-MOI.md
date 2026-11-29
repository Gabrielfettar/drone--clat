# Dialer Drone Éclat — installation

Décliné du dialer FormTech pour Drone Éclat. Il vit dans le dossier `dialer/` du dépôt du site, à côté du CRM (`crm/`).

Le dialer lance 3 appels en même temps avec ton numéro affiché, te connecte au premier qui décroche « comme un humain », et coupe les autres dès que tu parles.

## Comment il trie les appels

| Ce qui se passe | Ce que fait le dialer |
|---|---|
| Décroché en moins de **2,5 s** de sonnerie (mode avion, téléphone éteint, refus immédiat, annonce opérateur) | Raccroche tout seul, tu n'entends rien |
| Personne ne décroche après **15 s** de sonnerie (mode concentration, absent) | Raccroche avant la messagerie, **non facturé** |
| Décroché entre les deux | **Connecté à toi immédiatement** |
| Tu entends une messagerie | Touche **R** : coupé, le prochain qui décroche t'est passé |
| Tu parles (ou touche **Espace**) | Humain confirmé, les autres lignes raccrochent et sont **remises dans la file** |
| Fin de l'appel | Tu qualifies (**1** RDV, **2** À rappeler, **3** Pas intéressé, **4** Mauvais n°, **5** Autre), le lot suivant part tout seul |

Les seuils (2,5 s, 15 s, nombre de lignes, sensibilité micro) se règlent dans l'interface.

---

## 0. Voir l'interface tout de suite (mode démo, sans Twilio)

```bash
cd ~/Documents/dialer
npm install
npm run demo
```
Ouvre **http://localhost:3100** : données fictives, appels simulés quand tu cliques sur Démarrer. Rien n'est appelé pour de vrai. `Ctrl+C` pour arrêter.

## L'interface

- **Dialer** : en haut à gauche, le sélecteur de **fichier de leads** (importer un export CSV, passer d'un fichier à l'autre, renommer, supprimer). À droite : ton numéro, le nombre de lignes et les réglages, le **casque**, **Démarrer / Continuer**. En dessous : les compteurs du jour, l'**écran Live** (une carte par appel en cours), le panneau de **résultat d'appel** (touches 1 à 5, date du RDV), puis le tableau des contacts avec recherche, filtres, appel manuel, fiche contact.
- **Agenda** : les RDV de la semaine (et ceux sans date à compléter), avec lien « Ajouter à Google Agenda » dans la fiche.
- **Historique** : chaque appel, avec son issue, son délai de sonnerie et sa durée.
- **Statistiques** : appels, connectés, RDV, temps d'appel, temps de prospection, coût ; graphiques par jour, résultats, et **heatmap** des meilleurs créneaux.

## 1. Préparer Twilio (une seule fois)

1. **Passer en compte payant** : bouton *Upgrade* (20 $ de crédit, pas d'abonnement).
2. **Vérifier ton numéro mobile** : https://console.twilio.com/us1/develop/phone-numbers/manage/verified → *Add a new Caller ID* → `+33757…` → appel → tape le code dans OnOff.
3. **Autoriser la France** : https://console.twilio.com/us1/develop/voice/settings/geo-permissions → cocher *France*.
4. *(Recommandé)* Si les 3 appels partent un par un avec une seconde d'écart, augmente la cadence d'appels (*CPS*) dans *Voice → Settings*.

## 2. Installer les outils sur le Mac (une seule fois)

Ouvre le **Terminal** (Spotlight → « Terminal ») et colle ligne par ligne :

```bash
/bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"
brew install node ngrok
```

(Si `brew` est déjà installé, saute la première ligne.)

**ngrok** rend ton Mac joignable par Twilio :
1. Crée un compte gratuit sur https://dashboard.ngrok.com/signup
2. Copie ton *authtoken* (menu *Your Authtoken*) puis :
   ```bash
   ngrok config add-authtoken COLLE_TON_TOKEN
   ```
3. Dans *Domains*, réserve ton **domaine gratuit** (ex. `jdf-dialer.ngrok-free.app`). Il ne changera plus.

## 3. Installer le dialer (une seule fois)

Décompresse le dossier `dialer` (par ex. dans *Documents*), puis :

```bash
cd ~/Documents/dialer
npm install
cp .env.example .env
open -e .env
```

Remplis le fichier `.env` qui s'ouvre :
- `TWILIO_ACCOUNT_SID` et `TWILIO_AUTH_TOKEN` : page d'accueil de la console Twilio
- `USERS=Gabriel:+336XXXXXXXX:motdepasse` : prénom, numéro OnOff et mot de passe de chaque personne (voir la partie Équipe)
- `PUBLIC_URL=https://jdf-dialer.ngrok-free.app` : ton domaine ngrok

Enregistre et ferme.

## 4. Lancer une session (à chaque fois)

**Terminal n°1** — le tunnel :
```bash
ngrok http --url=jdf-dialer.ngrok-free.app 3000
```

**Terminal n°2** — le dialer (⌘T pour ouvrir un onglet) :
```bash
cd ~/Documents/dialer
npm start
```
Tu dois voir `✓ Numéro affiché vérifié` puis `✓ Dialer prêt`.

Ouvre **Chrome** sur **http://localhost:3000** (identifiant : ton prénom, mot de passe : le tien dans `USERS`).

1. **Importer un CSV** via le sélecteur de fichier en haut à gauche : il faut une colonne téléphone (« Téléphone », « Tel », « Mobile »…). Nom, prénom, société et les autres colonnes s'affichent pendant l'appel.
2. **Connecter le casque** → autorise le micro.
3. **▶ Démarrer**.

Pour arrêter : **■ Arrêter**, puis `Ctrl+C` dans les deux Terminaux.

## 5. Premier test (à faire avant la vraie prospection)

Importe un CSV avec **3 numéros de proches** sur des opérateurs différents et vérifie :
- que **ton numéro mobile** s'affiche chez eux ;
- qu'ils t'entendent bien, et toi eux ;
- qu'un proche qui laisse sonner est bien coupé à 15 s ;
- qu'un proche qui refuse l'appel (bouton rouge) tombe en « Machine » ou en messagerie.

## Équipe : chacun son compte et son 07

Le dialer est partagé, **une personne en session à la fois** :
- Chacun se connecte avec **son prénom et son mot de passe** et appelle avec **son propre 07**. Les rappels des prospects arrivent donc sur son téléphone.
- **Tout le monde peut tout faire à tout moment** (importer des CSV, consulter les fichiers, qualifier des contacts, agenda, statistiques), **sauf appeler** quand quelqu'un est déjà en appel : le bouton affiche « 🔒 Gabriel est en appel » et le dialer répond « Non, Gabriel est en appel en ce moment. ». S'il ferme son navigateur, le dialer se libère tout seul.
- Un CSV importé pendant la session de quelqu'un apparaît pour tous ; l'appel en cours continue sur son fichier.
- Fichiers de leads, résultats, agenda et historique sont **communs**. Chaque appel, résultat et RDV indique qui l'a fait. Historique, Statistiques et Agenda se filtrent par personne.

**Pour ajouter quelqu'un :**
1. Dans Twilio (*Verified Caller IDs*), ajoute son 07. Il reçoit l'appel de vérification sur son appli OnOff et tape le code.
2. Ajoute-le dans `USERS`, séparé par une virgule : `USERS=Gabriel:+336…:mdp1,Paul:+336…:mdp2` (pas de virgule dans les mots de passe).
3. Redémarre le dialer (sur Railway, il redémarre tout seul quand tu modifies une variable).

## Mise en ligne sur Railway (pour toute l'équipe, sans ngrok ni Mac allumé)

1. Dans le projet Railway **drone-eclat** : **New → GitHub Repo → drone--clat**, puis dans *Settings* du nouveau service : **Root Directory = `dialer`** et nom du service `dialer`.
2. **Variables** : `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN` et `USERS` (mêmes valeurs que dans ton `.env`). **Ne mets pas** `PUBLIC_URL`, elle est détectée automatiquement. Pour le lien avec le CRM : `CRM_URL` (adresse du CRM) et `CRM_LINK_SECRET` (même valeur que `CRM_DIALER_SECRET` côté CRM).
3. **Settings → Networking → Generate Domain** : Railway te donne l'adresse du dialer, à mettre dans `DIALER_URL` côté CRM.
4. **Volumes → New Volume**, chemin de montage **`/data`**. **Indispensable**, sinon les fichiers de leads, l'historique et les RDV sont effacés à chaque mise à jour.
5. Vérifie que l'option *Serverless* (mise en veille) est **désactivée**, sinon Twilio ne peut pas joindre le dialer quand il dort.
6. Dans **Deployments → View logs**, tu dois voir `✓ Gabriel : +33… vérifié` puis `✓ Dialer prêt`.
7. Chacun ouvre l'adresse du dialer dans Chrome et se connecte avec son prénom et son mot de passe.

Depuis le CRM, le bouton **Envoyer au dialer** d'une fiche ou d'une liste crée un fichier d'appels ici ; chaque appel et sa qualification reviennent sur la fiche du CRM.

**Reprendre tes fichiers déjà importés en local :** dans le dialer local, clique sur **Exporter** pour chaque fichier, puis réimporte les CSV dans la version en ligne. L'historique local ne suit pas.

**Mettre à jour le dialer** : chaque push sur `main` qui touche `dialer/` le redéploie. Les données restent sur le volume.

## Fichiers produits

- `data/` : tes fichiers de leads, résultats, RDV et l'historique (à sauvegarder de temps en temps)
- Bouton **Exporter** (Dialer) : le fichier de leads avec résultats et RDV en CSV
- `data/journal_appels.csv` : chaque appel avec son délai de sonnerie, pour régler les seuils

## Si ça ne marche pas

- **`✗ Fichier .env incomplet`** : une valeur n'est pas remplie dans `.env`.
- **`n'apparaît pas dans les Verified Caller IDs`** : refais l'étape 1.2.
- **Les appels échouent tous** : regarde *Monitor → Logs → Calls* dans Twilio ; le plus fréquent, c'est la France non cochée (étape 1.3).
- **Le casque ne se connecte pas** : utilise Chrome, autorise le micro, vérifie que ngrok tourne.
- **Erreur 11200 / 15003 dans Twilio** : ngrok n'est pas lancé ou `PUBLIC_URL` ne correspond pas à ton domaine ngrok.

`npm test` lance une simulation complète sans appeler personne.

# Déploiement

Railway suit la branche `main` du dépôt (dossier `dialer/`) : chaque push déclenche un déploiement.
Les données (contacts, journal) vivent sur le volume Railway monté dans `/data`.
