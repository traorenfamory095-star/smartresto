# SmartResto

Application de gestion de restaurant, projet d'équipe. Le site public (accueil, carte, réservation) et l'administration (commandes, cuisine, stock, factures…) sont faits avec Nuxt. Les données passent par une API Express qui les range dans MongoDB.

Pour aller plus loin :

- `CONTRIBUTING.md` : règles de l'équipe (qui écrit quoi, cycle des commandes, Git).
- `INSTALLATION-SOCLE.md` : détail du socle de l'API et des routes des commandes.
- La seconde moitié de ce fichier : propriétaire de chaque fichier.

## Pile technique

| Partie | Outils |
|---|---|
| Site et administration | Nuxt 4, Vue 3, Tailwind CSS 4 |
| API | Node.js, Express 5, Mongoose 9 |
| Base de données | MongoDB (installé en local, service Windows « MongoDB ») |
| Tests | Vitest |

Il faut **Node.js 20.19 ou plus récent** et **MongoDB** installé sur la machine.

## Lancer le projet (Windows)

Il faut **deux terminaux ouverts en même temps** : un pour l'API, un pour le site.

### 1. Première fois seulement

```bash
git clone <adresse-du-depot>
cd smartresto
npm install
copy .env.example .env
```

Le fichier `.env` contient les réglages de ta machine. **Il ne se commite jamais** (il est dans `.gitignore`).

| Variable | Rôle | Valeur par défaut |
|---|---|---|
| `MONGODB_URI` | Adresse de la base MongoDB | `mongodb://127.0.0.1:27017/smartresto` |
| `API_PORT` | Port de l'API (pas `PORT` : Nuxt lit aussi `.env` et le prendrait pour le site) | `3001` |
| `FRONT_ORIGIN` | Adresse du site autorisée à appeler l'API (CORS) | `http://localhost:3000` |
| `JWT_SECRET` | Clé de signature des jetons de connexion (module de Gaël) | vide pour l'instant |

### 2. Vérifier que MongoDB tourne

MongoDB s'installe comme un service Windows. Dans PowerShell :

```powershell
Get-Service MongoDB
```

S'il n'est pas `Running` : `Start-Service MongoDB` (dans un PowerShell lancé en administrateur).

### 3. Remplir la base

```bash
npm run db:import
```

Cette commande **vide la base et la remplit** avec les fichiers `db/*.json`. Relance-la quand tu veux repartir des données de départ.

### 4. Terminal 1 : l'API

```bash
npm run api
```

L'API tourne sur http://localhost:3001 et redémarre seule quand tu modifies un fichier de `api/`. Pour vérifier, ouvre http://localhost:3001/sante : tu dois voir `{"api":"ok","base":"connectée"}`.

### 5. Terminal 2 : le site

```bash
npm run dev
```

Le site tourne sur http://localhost:3000.

## Scripts npm

| Commande | Rôle |
|---|---|
| `npm run dev` | Lance le site Nuxt en développement (port 3000) |
| `npm run api` | Lance l'API Express avec nodemon (port 3001) |
| `npm run db:import` | Vide MongoDB et la remplit depuis `db/*.json` |
| `npm run db:check` | Vérifie les références entre les fichiers `db/*.json` (à lancer avant une PR qui touche `db/`) |
| `npm test` | Lance tous les tests Vitest |
| `npm run build` | Construit le site pour la production |
| `npm run generate` | Génère une version statique du site |
| `npm run preview` | Prévisualise la version construite |
| `npm run api:garder` | **Ancien mode, obsolète** : lance JSON Server sur `db.json`. Il n'utilise ni MongoDB ni les règles de l'API. À ne plus utiliser. |

## L'API en bref

```
api/
├── index.js          démarrage : connexion à MongoDB puis écoute sur API_PORT
├── app.js            Express, CORS, /sante, chargement des modules, gestion des erreurs
├── config.js         lecture du fichier .env
├── socle/            outils communs à tous les modules
├── modules/          un dossier par module : modele.js + routes.js
└── scripts/
    └── importer.js   npm run db:import
```

### Les modules

Chaque fichier `api/modules/<module>/routes.js` est **chargé automatiquement** : il exporte par défaut un `Router` d'Express. Il n'y a rien à déclarer ailleurs.

| Module | État | Routes |
|---|---|---|
| `commandes` (Traoré) | Migré | `/commandes`, `/commandes/serveurs`, `/commandes/:id/statut`, `/lignesCommande` |
| `demandes` (Traoré) | Migré | `/demandes` (commandes envoyées par les clients depuis le site) |
| `stock` (Julien) | Migré | `/ingredients`, `/ingredients/alertes`, `/mouvementsStock` |
| `tables` (Théophile) | Migré | `/tables`, `/tables/disponibles`, `/reservations` |
| `cuisine` (Jephte) | Migré | `/cuisine/file`, `/cuisine/lignes/:id`, `/cuisine/commandes/:id` |
| `fournisseurs` (Sammy) | Migré | `/fournisseurs`, `/approvisionnements` |
| Plats, catégories, employés et connexion, factures et paiements | **À migrer** | Ces routes répondent pour l'instant `404 Route inconnue` |

Tant qu'un module n'est pas migré, les pages du site qui en ont besoin affichent une erreur. C'est normal.

### Les outils du socle (`api/socle/`)

| Fichier | Outil | À quoi il sert |
|---|---|---|
| `erreurs.js` | `ErreurApi` | `throw new ErreurApi(409, 'message', details)` : l'erreur est renvoyée proprement |
| `filtres.js` | `lister()` | Liste avec filtres, tri, pagination et recherche, comme JSON Server |
| `corps.js` | `champsAutorises()` | Refuse (400) tout champ non prévu dans le corps d'une requête |
| `ids.js` | `verifierId()` | Vérifie un identifiant (400 s'il est mal formé) |
| `droits.js` | `exigerConnexion`, `exigerRole(...)` | Droits d'accès. **Version provisoire** : tout le monde est admin jusqu'à la version de Gaël |
| `appelInterne.js` | `appelApi()` | Appelle la route d'un autre module |
| `json.js` | — | Transforme `_id` en `id` et ne renvoie jamais de mot de passe |

### Ce qu'il faut savoir côté site

- **Les identifiants sont du texte** (ObjectId de MongoDB, ex. `650000007cefc05100000017`). Plus de `Number()` ni de `parseInt()` sur un id : compare-les en texte.
- **Les erreurs** ont toujours la forme `{ "message": "...", "details": { ... } }`. `useApi()` affiche le `message` des refus 4xx.
- **Les listes** acceptent les paramètres de JSON Server : `?champ=valeur`, `_sort`, `_order` (`asc` ou `desc`), `_limit`, `_page` et `q` (recherche). Avec `_limit` ou `_page`, le total est dans l'en-tête `X-Total-Count`. Un filtre non prévu par le module renvoie 400.
- **Les prix, statuts et dates** de création sont décidés par l'API : ne les envoie pas (exemple : `POST /commandes` sans `prixUnitaire`).

## Demandes des clients

Le client n'a ni compte, ni table : depuis le site public, il envoie une **demande**. Un serveur la prend en charge sur la page des commandes, choisit la table, et elle devient une vraie commande.

| Méthode | Chemin | Rôle requis | Ce qu'elle fait |
|---|---|---|---|
| POST | `/demandes` | aucun | Crée, toujours `en_attente` ; `statut` et `prixUnitaire` sont refusés (400) ; 409 si un plat n'est plus disponible |
| GET | `/demandes` | serveur, gerant, admin | Liste ; filtre `statut` ; tri `creeLe` ; recherche `q` sur le nom et le téléphone |
| GET | `/demandes/:id` | serveur, gerant, admin | Une demande, ou 404 |
| PATCH | `/demandes/:id` | serveur, gerant, admin | `traitee` (avec `commandeId`) ou `refusee` ; 409 si elle est déjà close |

`GET /commandes/serveurs` (employé connecté) renvoie seulement l'`id` et le `nom` des employés qui ont pris des commandes : les serveurs et caissiers voient les noms dans la liste sans avoir accès à `/employes`. Toutes les requêtes sont dans `api/modules/demandes/demandes.http`.

## Tables et réservations

Module `api/modules/tables/` : un seul `routes.js` pour les deux ressources. Les jours (`date`, `"2026-12-24"`) et les heures (`heure`, `"20:00"`) restent du texte. Une réservation occupe sa table **2 heures** : deux réservations confirmées de la même table, le même jour, ne peuvent pas commencer à moins de 2 h d'écart.

| Méthode | Chemin | Rôle requis | Ce qu'elle fait |
|---|---|---|---|
| GET | `/tables` | aucun | Liste ; filtres `zone`, `actif` ; tri `numero`, `capacite` |
| GET | `/tables/disponibles?date=&heure=&personnes=` | aucun | Tables actives assez grandes et libres sur ce créneau, les plus petites d'abord ; 400 si un paramètre est mal formé |
| GET | `/tables/:id` | aucun | Une table, ou 404 |
| POST | `/tables` | gerant, admin | Crée ; 409 si le numéro existe déjà ; zone `terrasse`, `salle` ou `vip` |
| PUT, PATCH | `/tables/:id` | gerant, admin | Remplace / modifie |
| DELETE | `/tables/:id` | gerant, admin | 204 ; 409 si la table a des réservations à venir ou une commande en cours (la désactiver plutôt) |
| GET | `/reservations` | employé connecté | Liste ; filtres `tableId`, `date`, `statut` ; tri `date`, `heure`, `nbPersonnes` ; recherche `q` sur le nom et le téléphone |
| GET | `/reservations/:id` | employé connecté | Une réservation, ou 404 |
| POST | `/reservations` | aucun (le client réserve depuis `/reserver`) | Crée, toujours `confirmee` (le champ `statut` est refusé) ; 400 si date passée ou table trop petite ; 409 si créneau pris |
| PUT, PATCH | `/reservations/:id` | serveur, gerant, admin | Modifie avec les mêmes contrôles ; le statut ne peut que passer de `confirmee` à `annulee` ou `terminee` ; 409 sur une réservation déjà close |
| DELETE | `/reservations/:id` | gerant, admin | Supprime, 204 |

`GET /reservations` est protégée parce que la liste contient les noms et téléphones des clients : la page publique `/reserver` passe donc par `/tables/disponibles`.

Exemple : `GET /tables/disponibles?date=2026-12-24&heure=20:00&personnes=5` renvoie les tables 8 et 9 (6 places) puis 10 (8 places).

```json
[
  { "id": "650000003915396b00000008", "numero": 8, "capacite": 6, "zone": "salle", "actif": true },
  { "id": "650000003915396b00000009", "numero": 9, "capacite": 6, "zone": "salle", "actif": true },
  { "id": "650000003915396b0000000a", "numero": 10, "capacite": 8, "zone": "vip", "actif": true }
]
```

Un créneau déjà pris répond `409` :

```json
{ "message": "La table 3 est déjà réservée à 20:00 ce jour-là", "details": { "heure": "20:00" } }
```

Index : `numero` unique sur `tables`, et index composé `{ tableId, date, statut }` sur `reservations` (la recherche de conflit filtre toujours sur ces trois champs). Toutes les requêtes, succès et erreurs, sont dans `api/modules/tables/tables.http` (extension VS Code REST Client). Les règles pures (chevauchement, jour à Goma, statuts) sont testées dans `app/tests/tables/`.

## Cuisine

Module `api/modules/cuisine/` : il n'a aucune collection. Il lit les commandes, les lignes, les plats et les tables par une agrégation, et n'écrit qu'en appelant les routes des commandes, qui gardent le contrôle du cycle de vie.

| Méthode | Chemin | Rôle requis | Ce qu'elle fait |
|---|---|---|---|
| GET | `/cuisine/file` | cuisinier, gerant, admin | Commandes `en_attente` et `en_preparation` avec leurs lignes, le nom des plats et le numéro de table, les plus anciennes d'abord ; `?avecPretes=true` ajoute les commandes `prete` |
| PATCH | `/cuisine/lignes/:id` | cuisinier, gerant, admin | `{ statutCuisine }` : avance la ligne d'une étape ; démarre la commande si elle attendait, et la passe à `prete` avec sa dernière ligne ; 409 si une étape est sautée |
| PATCH | `/cuisine/commandes/:id` | cuisinier, gerant, admin | `{ statut }` : `en_preparation` ou `prete` ; 409 si des lignes ne sont pas prêtes ou si la transition est interdite |

Exemple de réponse de `GET /cuisine/file` (extrait) :

```json
[{ "id": "650000007cefc05100000016", "statut": "en_preparation", "table": { "numero": 5 }, "lignesPretes": 0,
   "lignes": [{ "id": "6500000002d46f4600000040", "quantite": 1, "statutCuisine": "en_preparation", "plat": { "nom": "Primus 65cl", "tempsPreparationMin": 1 } }] }]
```

`PATCH /cuisine/lignes/:id` renvoie `{ "ligne": {…}, "commande": null }` ; `commande` est remplie quand elle vient de passer à `prete`. Toutes les requêtes, succès et erreurs, sont dans `api/modules/cuisine/cuisine.http`.

## Les données

- `db/*.json` : les données de départ, une ressource par fichier. C'est la seule source de `npm run db:import`. Pour changer les données partagées, modifie ton fichier dans une PR, puis lance `npm run db:check`.
- `db.json` et `db-*.json` ne sont plus utilisés par l'API. Ils ne servaient qu'à l'ancien mode JSON Server (`npm run api:garder`).
- L'import garde les correspondances entre ressources : un ancien numéro devient toujours le même ObjectId sur toutes les machines.

## Tests

```bash
npm test
```

Les tests sont dans `app/tests/<module>/` pour le site, et dans `tests/<module>/` pour la logique de l'API (exemple : `tests/stock/`).

## Travailler en équipe (Git)

1. Mets `main` à jour : `git checkout main` puis `git pull origin main`.
2. Crée ta branche : `git checkout -b feat/<module>-<prenom>` (exemple : `feat/plats-tresor`).
3. Commits avec un préfixe : `feat:`, `fix:`, `refactor:`, `test:`, `docs:`, `chore:`.
4. Avant de pousser : `git pull origin main` sur ta branche, puis `npm test`.
5. Ouvre une Pull Request. Seul Traoré fusionne dans `main`. Ses propres PR sont relues par un autre membre.

Ne commite jamais `.env`, ni `node_modules`. Les règles complètes sont dans `CONTRIBUTING.md`.

## Si ça ne marche pas

- **`/sante` répond `"base":"déconnectée"` ou l'API s'arrête au démarrage** : MongoDB ne tourne pas. Vérifie avec `Get-Service MongoDB`, puis lance `Start-Service MongoDB`. Vérifie aussi `MONGODB_URI` dans `.env`.
- **`.env` absent** : `copy .env.example .env`.
- **`Port already in use` (3000 ou 3001)** : un ancien terminal est encore ouvert. Ferme-le, ou cherche le programme avec `netstat -ano | findstr :3001`.
- **Le site démarre sur 3001 au lieu de 3000** : ton `.env` contient encore `PORT=3001`. Renomme la ligne en `API_PORT=3001`, puis relance `npm run api` et `npm run dev`.
- **« Route inconnue : GET /plats »** (ou `/tables`, `/categories`…) : ce module n'est pas encore migré vers l'API. Ce n'est pas une erreur de ta part.
- **« Identifiant mal formé »** : un id envoyé n'est pas un ObjectId. Cherche un `Number()` ou un ancien id numérique dans le code.
- **Page blanche ou « Impossible de joindre l'API »** : vérifie que l'API (terminal 1) tourne bien.
- **Données bizarres après tes essais** : `npm run db:import` remet tout à zéro.

## API fournisseurs et approvisionnements

Le module de Sammy expose les routes suivantes :

| Méthode | Chemin | Rôle | Description | Exemple de réponse |
|---|---|---|---|---|
| GET | `/fournisseurs` | connecté | Liste les fournisseurs; filtres `categorie`, `_sort`, `_order`, `_limit`, `_page`, `q` | `200 [{"id":"…","nom":"Pêcherie du Lac Kivu"}]` |
| GET | `/fournisseurs/:id` | connecté | Affiche un fournisseur | `200 {"id":"…","nom":"Pêcherie du Lac Kivu"}` |
| POST | `/fournisseurs` | admin, gérant | Crée un fournisseur | `201 {"id":"…","nom":"Nouveau fournisseur"}` |
| PUT/PATCH | `/fournisseurs/:id` | admin, gérant | Modifie un fournisseur | `200 {"id":"…","nom":"Fournisseur modifié"}` |
| DELETE | `/fournisseurs/:id` | admin, gérant | Supprime un fournisseur sans approvisionnement | `204` sans corps |
| GET | `/approvisionnements` | connecté | Liste les approvisionnements; filtres `fournisseurId`, `statut`, `_sort`, `_order`, `_limit`, `_page` | `200 [{"id":"…","statut":"commande"}]` |
| GET | `/approvisionnements/:id` | connecté | Affiche un approvisionnement | `200 {"id":"…","statut":"commande","lignes":[…]}` |
| POST | `/approvisionnements` | admin, gérant | Crée une commande avec ses lignes | `201 {"id":"…","statut":"commande","lignes":[…]}` |
| PUT/PATCH | `/approvisionnements/:id` | admin, gérant | Modifie une commande non reçue | `200 {"id":"…","statut":"commande"}` |
| PATCH | `/approvisionnements/:id/recevoir` | admin, gérant | Reçoit la commande et appelle l'API stock | `200 {"id":"…","statut":"recue","dateReception":"AAAA-MM-JJ"}` |
| DELETE | `/approvisionnements/:id` | admin, gérant | Supprime une commande non reçue | `204` sans corps |

Les erreurs utilisent la forme `{"message":"…","details":{}}`. Les données invalides renvoient `400`, une ressource absente `404` et une suppression ou réception incompatible avec l'état courant `409`.
Les exemples exécutables, y compris les cas d'erreur, sont dans [`api/modules/fournisseurs/approvisionnements.http`](./api/modules/fournisseurs/approvisionnements.http).
## Personnel et authentification

Module de Gaël : connexion par jeton JWT, droits par rôle et gestion des employés.

### Configurer le secret

Dans votre `.env`, ajoutez une longue chaîne aléatoire sur la **même ligne** que le nom :

```dotenv
JWT_SECRET=une-tres-longue-chaine-aleatoire
```

Pour en générer une : `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`.
Le fichier `.env` ne doit jamais être commité. Après toute modification, relancez `npm run api` : `nodemon` ne relit pas `.env`.

### Comptes de démonstration

Après `npm run db:import`, tous les comptes ont le mot de passe `1234`.

| E-mail | Rôle | Remarque |
|---|---|---|
| `admin@smartresto.cd` | admin | accès à tout |
| `neema@smartresto.cd` | gérant | accès à tout, sans pouvoir créer ni modifier un admin |
| `amani@smartresto.cd` | serveur | compte de la démonstration |
| `zawadi@smartresto.cd` | serveur | |
| `baraka@smartresto.cd` | cuisinier | |
| `furaha@smartresto.cd` | caissier | |
| `jengo@smartresto.cd` | serveur | compte désactivé : connexion refusée (403) |

### Obtenir et envoyer un jeton

`POST /auth/connexion` renvoie un jeton valable 8 heures :

```json
{
  "jeton": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
  "utilisateur": {
    "id": "65000000d06d460f00000001",
    "nom": "Administrateur",
    "email": "admin@smartresto.cd",
    "role": "admin"
  }
}
```

Ensuite, envoyez-le dans l'en-tête de chaque requête :

```
Authorization: Bearer <jeton>
```

Dans un fichier `.http` (extension REST Client) :

```http
# @name admin
POST http://127.0.0.1:3001/auth/connexion
Content-Type: application/json

{ "email": "admin@smartresto.cd", "motDePasse": "1234" }

###
GET http://127.0.0.1:3001/employes
Authorization: Bearer {{admin.response.body.jeton}}
```

Sur le site, `useAuth` garde le jeton dans le cookie `smartresto-jeton` et l'utilisateur dans `smartresto-session`. `useApi` envoie le jeton à chaque requête : n'appelez jamais l'API avec `$fetch` directement.

### Routes

| Méthode | Chemin | Rôle requis | Ce qu'elle fait |
|---|---|---|---|
| POST | `/auth/connexion` | aucun | `{ email, motDePasse }` : renvoie `{ jeton, utilisateur }`. 401 si les identifiants sont faux, 403 si le compte est désactivé, 400 si l'e-mail n'est pas un texte |
| GET | `/auth/moi` | connecté | L'utilisateur du jeton |
| GET | `/employes` | gérant, admin | Liste sans mot de passe. Filtres `role`, `actif`, `email`, recherche `q` sur nom et e-mail, tri `_sort` et `_order` |
| GET | `/employes/:id` | gérant, admin | Un employé, ou 404 |
| POST | `/employes` | gérant, admin | Crée un employé (mot de passe haché avec bcrypt). 409 si l'e-mail existe, 403 si un gérant crée un admin |
| PUT | `/employes/:id` | gérant, admin | Remplace l'employé, sauf le mot de passe |
| PATCH | `/employes/:id` | gérant, admin | Modifie une partie des champs, dont `actif` et `motDePasse` (re-haché) |
| DELETE | `/employes/:id` | admin | 204 ; 409 si l'employé a déjà servi des commandes (désactivez-le plutôt) |

Exemple de réponse de `GET /employes` (le champ `motDePasse` n'est jamais renvoyé) :

```json
[
  {
    "id": "65000000d06d460f00000003",
    "nom": "Amani Kasereka",
    "email": "amani@smartresto.cd",
    "role": "serveur",
    "actif": true,
    "creeLe": "2026-10-02"
  }
]
```

### Règles de sécurité

- Le mot de passe est stocké sous forme d'empreinte bcrypt, jamais en clair, et n'apparaît dans aucune réponse.
- Sans jeton, ou avec un jeton invalide ou expiré : **401**. Avec un jeton valide mais un rôle insuffisant : **403**.
- L'employé est relu en base à chaque requête : un compte désactivé perd ses droits immédiatement, sans attendre l'expiration du jeton.
- Un gérant ne peut ni attribuer le rôle admin, ni modifier un administrateur.
- On ne peut pas se désactiver soi-même ni changer son propre rôle (409).
- Le même message « E-mail ou mot de passe incorrect » est renvoyé que l'e-mail soit inconnu ou le mot de passe faux.

### Droits d'affichage par rôle (menu et middleware)

| Rôle | Pages accessibles |
|---|---|
| admin, gérant | toutes |
| serveur | commandes, carte, tables, réservations |
| cuisinier | cuisine, carte |
| caissier | factures, commandes |

Les règles sont dans `app/utils/permissions.js` ; la vérification côté API se fait dans `api/socle/droits.js`.

# Propriété des fichiers — SmartResto
## Propriété des fichiers

Ce document précise le propriétaire de chaque fichier et les limites de modification. Il complète `CONTRIBUTING.md`, qui reste la référence officielle. Les commentaires placés dans les fichiers source rappellent ces règles ; pour les fichiers JSON et `package.json`, où les commentaires invalideraient le format, cette table fait foi.

### Membres et périmètres

- **Traoré — Tech Leader + Commandes** : socle Nuxt, layout, API commune, notifications, formatage, configuration, scripts de base de données, commandes et lignes de commande. Fusionne les PR dans `main`. Les PR de Traoré doivent être relues par un autre membre. Possède aussi les composants et fonctions partagés (`app/components/ui/`, `app/utils/`, couleurs du thème) et le site public (accueil, à propos, spéciaux, contact).
- **Théophile — Tables et réservations** : pages, composants, composable et données de tables/réservations.
- **Tresor — Plats** : page, composants, composable et données des plats.
- **Shammah — Catégories et carte** : pages, composants, composable et données des catégories ; affiche les plats via l’API.
- **Jephte — Cuisine** : écran cuisine et suivi des statuts de préparation. Ne possède pas les données complètes des commandes.
- **Jean-Pierre — Factures et paiements** : pages, composants, composable, données de factures et paiements.
- **Gaël — Personnel et rôles** : connexion, personnel, middleware, composable d’authentification et données employés.
- **Julien — Ingrédients et stock** : page, composants, composable et données d’ingrédients/mouvements de stock.
- **Sammy — Fournisseurs et approvisionnements** : pages, composants, composable et données fournisseurs/approvisionnements.
- **Resia — Rapports de ventes** : pages, composants et composable des rapports ; lecture des données par l’API uniquement.

### Propriétaire des fichiers présents

| Chemin relatif à `smartresto/` | Propriétaire | Limite principale |
|---|---|---|
| `app/app.vue` | Traoré | Socle global ; changement coordonné uniquement |
| `app/layouts/default.vue` | Traoré | Layout partagé ; changement coordonné uniquement |
| `app/assets/css/main.css` | Traoré | Styles globaux partagés |
| `app/composables/useApi.js` | Traoré | Client API commun |
| `app/composables/useNotifier.js` | Traoré | Notifications communes |
| `app/utils/format.js` | Traoré | Formatage commun |
| `app/layouts/public.vue` | Traoré | Layout du site public (barre du haut, pied de page) ; changement coordonné uniquement |
| `app/assets/css/theme.css` | Traoré | Couleurs, arrondis et police du prototype (`@theme`) ; nouvelle couleur par Issue |
| `app/components/ui/*` | Traoré | Composants partagés (`UiBouton`, `UiCarte`, `UiBadge`, `UiBadgeStatut`, `UiChamp`, `UiEtat`, `UiModal`, `UiConfirmer`, `UiIcone`, `UiNotification`) ; utilisables par tous, modifiables par Traoré seul |
| `app/components/public/*` | Traoré | Composants du site public |
| `app/utils/navigation.js` | Traoré | Source unique des liens du menu admin, du menu public et des routes publiques ; nouveau lien par Issue |
| `app/utils/roles.js` | Traoré | Liste et libellés des rôles ; les droits par rôle restent à Gaël |
| `app/utils/statuts.js` | Traoré | Libellés et couleurs des statuts, cycle de vie des commandes |
| `app/utils/erreurApi.js` | Traoré | Messages d’erreur de l’API (utilisé par `useApi`) |
| `app/composables/useAuth.js` | Gaël ; interface initiale coordonnée par Traoré | Conserver l’interface convenue et prévenir les consommateurs avant tout changement |
| `app/pages/commandes/index.vue` | Traoré | Commandes ; autres modules ne changent que les champs autorisés via API |
| `app/pages/tables/index.vue` | Théophile | Tables |
| `app/pages/reservations/index.vue` | Théophile | Réservations et disponibilité |
| `app/pages/plats/index.vue` | Tresor | Plats ; ne modifie pas les catégories |
| `app/pages/categories/index.vue` | Shammah | Catégories |
| `app/pages/carte.vue` | Shammah | Carte ; lit les plats via l’API |
| `app/pages/cuisine/index.vue` | Jephte | Cuisine ; statut vers `en_preparation`/`prete` uniquement |
| `app/pages/factures/index.vue` | Jean-Pierre | Factures et paiements |
| `app/pages/connexion.vue` | Gaël | Connexion et autorisations |
| `app/pages/personnel/index.vue` | Gaël | Personnel et rôles |
| `app/pages/stock/index.vue` | Julien | Ingrédients et mouvements de stock |
| `app/pages/fournisseurs/index.vue` | Sammy | Fournisseurs |
| `app/pages/approvisionnements/index.vue` | Sammy | Approvisionnements et réception |
| `app/pages/rapports/index.vue` | Resia | Rapports en lecture seule |
| `app/pages/index.vue` | Traoré | Accueil du site public |
| `app/pages/tableau-de-bord.vue` | Traoré | Accueil de l’administration : raccourcis vers les modules |
| `app/pages/a-propos.vue` | Traoré | Page publique |
| `app/pages/speciaux.vue` | Traoré | Page publique ; plats lus via l’API |
| `app/pages/contact.vue` | Traoré | Page publique ; formulaire de démonstration, rien n’est envoyé |
| `app/pages/reserver.vue` | Théophile | Formulaire de réservation côté client ; écrit dans `reservations` |
| `nuxt.config.ts` | Traoré | Configuration Nuxt partagée |
| `tailwind.config.js` | Traoré | Configuration Tailwind partagée |
| `tsconfig.json` | Traoré | Configuration TypeScript partagée |
| `package.json` | Traoré | Scripts/dépendances ; aucune dépendance ajoutée sans son accord |
| `package-lock.json` | Traoré | Verrouillage des dépendances ; ne pas modifier séparément de `package.json` |
| `scripts/build-db.js` | Traoré | Construisait `db.json` pour l'ancien mode JSON Server ; plus utilisé par l'API |
| `scripts/verifier-db.js` | Traoré | Validation des données/références |
| `README.md` | Traoré | Instructions d’installation et de démarrage |
| `.gitignore` | Traoré | Fichiers exclus de Git |
| `CONTRIBUTING.md` (à la racine du dépôt) | Traoré, avec règles communes à l’équipe | Document de référence ; changements annoncés à toute l’équipe |
| `app/tests/exemple.test.js`, `app/tests/socle/*` | Traoré | Tests du socle (formatage, navigation, statuts, erreurs de l’API) |
| `api/app.js`, `api/index.js`, `api/config.js`, `api/socle/*`, `api/scripts/*` | Traoré | Socle de l'API ; `api/socle/droits.js` sera remplacé par Gaël |
| `api/modules/commandes/*` | Traoré | Routes des commandes et des lignes de commande |
| `api/modules/cuisine/*` | Jephte | Routes de la cuisine ; aucune écriture directe dans `commandes` ni `lignesCommande` |
| `api/modules/stock/*`, `tests/stock/*` | Julien | Routes des ingrédients et des mouvements de stock |
| `.env.example` | Traoré | Modèle du fichier `.env` (jamais de vraie valeur secrète) |
| `INSTALLATION-SOCLE.md` | Traoré | Guide du socle de l'API |

### Propriétaire des données JSON

Les fichiers JSON ne supportent pas les commentaires. Ne pas ajouter de `//` ou `/* */` dans ces fichiers : cela casserait le JSON. Leur propriété est déclarée ici.

| Fichier | Propriétaire | Règles d’écriture |
|---|---|---|
| `db/plats.json` | Tresor | Écriture par Tresor uniquement |
| `db/categories.json` | Shammah | Écriture par Shammah uniquement |
| `db/tables.json` | Théophile | Écriture par Théophile uniquement |
| `db/reservations.json` | Théophile | Écriture par Théophile uniquement |
| `db/commandes.json` | Traoré | Jephte ne modifie que le statut vers `en_preparation` ou `prete`; Jean-Pierre ne modifie que le statut vers `payee` |
| `db/lignesCommande.json` | Traoré | Jephte ne modifie que `statutCuisine` |
| `db/employes.json` | Gaël | Écriture par Gaël uniquement |
| `db/factures.json` | Jean-Pierre | Écriture par Jean-Pierre uniquement |
| `db/paiements.json` | Jean-Pierre | Écriture par Jean-Pierre uniquement |
| `db/ingredients.json` | Julien | Sammy ne modifie que `stock`, à la réception valide d’un approvisionnement |
| `db/mouvementsStock.json` | Julien | Sammy peut créer un mouvement `entree` à la réception ; pas de réécriture de l’historique |
| `db/fournisseurs.json` | Sammy | Écriture par Sammy uniquement |
| `db/approvisionnements.json` | Sammy | Écriture par Sammy uniquement |
| `db.json`, `db-*.json` | Ancien mode JSON Server | Plus utilisés par l'API ; ne pas modifier |

### Fichiers à créer par module

Ces fichiers n’étaient pas tous présents dans l’archive. Créez-les seulement si nécessaires, en conservant les propriétaires suivants :

| Chemin proposé | Propriétaire |
|---|---|
| `app/components/commandes/*`, `app/composables/useCommandes.js`, `app/composables/usePanier.js` | Traoré |
| `app/components/tables/*`, `app/composables/useTables.js` | Théophile |
| `app/components/reservations/*` | Théophile |
| `app/components/plats/*`, `app/composables/usePlats.js` | Tresor |
| `app/components/categories/*`, `app/composables/useCategories.js` | Shammah |
| `app/components/cuisine/*`, `app/composables/useCuisine.js` | Jephte |
| `app/components/factures/*`, `app/composables/useFactures.js` | Jean-Pierre |
| `app/components/personnel/*`, `app/middleware/*` | Gaël |
| `app/components/stock/*`, `app/composables/useStock.js` | Julien |
| `app/components/fournisseurs/*`, `app/composables/useFournisseurs.js` | Sammy |
| `app/components/rapports/*`, `app/composables/useRapports.js` | Resia |
| `app/tests/<module>/*`, `tests/<module>/*` | Propriétaire du module correspondant |
| `api/modules/<module>/*` | Propriétaire du module correspondant |

### Composants et fonctions partagés du socle

Le socle fournit à tous les modules :

- les composants `app/components/ui/*` (`UiBouton`, `UiCarte`, `UiBadge`, `UiBadgeStatut`, `UiChamp`, `UiEtat`, `UiModal`, `UiConfirmer`, `UiIcone`, `UiNotification`) ;
- les fonctions `formaterPrix`, `formaterDate`, `formaterHeure` (`app/utils/format.js`), `infoStatut` et `transitionCommandeValide` (`app/utils/statuts.js`), `libelleRole` (`app/utils/roles.js`) ;
- les couleurs et arrondis de `app/assets/css/theme.css` (`bg-fond`, `bg-carte`, `text-gris`, `border-bordure`, `text-accent`, `rounded-carte`, `bg-degrade-orange`...) ;
- la liste des liens `app/utils/navigation.js` : le layout admin affiche `MENU_ADMIN` filtré par `useAuth().peut(chemin)`, et le middleware de Gaël lit `ROUTES_PUBLIQUES`.

Ils s’utilisent sans import (Nuxt les importe tout seul). Ce n’est pas « importer le fichier d’un autre module » : aucun malus. Les modifier est interdit : un besoin (nouvelle variante, couleur, lien de menu) passe par une Issue à Traoré. Les composants propres à un module restent dans `app/components/<module>/` et appartiennent à ce module.

Contrat de `useAuth().peut(chemin)` : il reçoit un chemin (`"/plats"`, `"/stock/mouvements"`) ; une sous-page suit le droit de son module (`trouverLien(chemin)` renvoie le module). `seConnecter(email, motDePasse)` renvoie `{ ok: true }` ou `{ ok: false, erreur: 'message lisible' }`.

### Règles non négociables

1. Ne modifier que ses fichiers. Si un changement est nécessaire ailleurs, ouvrir une Issue et obtenir l’accord du propriétaire.
2. Communiquer entre modules via l’API, pas par imports directs du code d’un autre module.
3. Aucun commit direct sur `main`. Utiliser `feat/<module>-<prenom>` et une Pull Request.
4. Seul Traoré fusionne les PR ; ses propres PR sont relues par un autre membre.
5. Aucune dépendance nouvelle sans accord de Traoré.
6. `npm run db:import` remet les données de MongoDB à zéro depuis `db/*.json` ; `npm run api` lance l’API sans toucher aux données.
7. Cycle des commandes : `en_attente → en_preparation → prete → servie → payee`; l’annulation est possible avant `payee`.
8. Les composants et fonctions du socle (section précédente) s’utilisent librement mais ne se modifient pas : Issue à Traoré. Pas de bibliothèque de composants ni d’icônes ajoutée.
