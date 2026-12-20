# Socle backend et routes de commandes

## Installation (Traoré)
1. Créer la branche : `git checkout -b feat/api-socle-traore`
2. Copier `api/` et `.env.example` à la racine du projet (à côté de `db/`).
3. Installer les dépendances (Node 20.19 ou plus) :
   `npm install express@5 mongoose@9 dotenv cors bcryptjs jsonwebtoken`
   `npm install -D nodemon`
4. Dans `package.json`, remplacer le script `api` et ajouter `db:import` :
   `"api": "nodemon api/index.js",`
   `"db:import": "node api/scripts/importer.js",`
5. Copier `.env.example` vers `.env`, et vérifier que `.env` est dans `.gitignore`.
6. MongoDB démarré, puis `npm run db:import` et `npm run api`.
7. Vérifier http://localhost:3001/sante, puis lancer les requêtes de `api/commandes.http`.

## Pour les coéquipiers
- Vos routes : `api/modules/<module>/routes.js` (export par défaut d'un `Router`), chargé automatiquement.
- Modèles : `api/modules/<module>/modele.js`. Gardez les noms de collection (`plats`, `mouvementsStock`…).
- Listes : `lister()` de `socle/filtres.js`. Corps des requêtes : `champsAutorises()`.
- Erreurs : `throw new ErreurApi(409, 'message')`.
- Droits : `exigerConnexion` et `exigerRole('gerant', 'admin')` (provisoires, Gaël les remplace).
- Appel d'un autre module : `appelApi(req, 'PATCH', chemin, corps)`.
- Gaël : l'import range l'empreinte bcrypt dans le champ `motDePasse`, jamais renvoyé.
- `_expand` et `_embed` de JSON Server ne sont pas repris.

## Routes de Traoré
| Méthode | Chemin | Rôle |
|---|---|---|
| GET | /commandes, /commandes/:id, /lignesCommande, /lignesCommande/:id | connecté |
| POST | /commandes (avec `lignes`) | serveur, gerant, admin |
| PATCH | /commandes/:id (table, couverts, note ; en attente) | serveur, gerant, admin |
| PATCH | /commandes/:id/statut | cuisinier, serveur ou caissier selon le statut ; gerant, admin |
| PATCH | /lignesCommande/:id | cuisinier (`statutCuisine`), serveur (`quantite`, `remarque`) |
| POST, DELETE | /lignesCommande, /lignesCommande/:id (en attente) | serveur, gerant, admin |

Exemple (`PATCH /commandes/:id/statut`, transition interdite, 409) :
`{ "message": "Transition interdite : en_attente vers payee", "details": {} }`

## À changer dans le front
- Créer une commande en une seule requête, sans envoyer `prixUnitaire`.
- Changer le statut avec `PATCH /commandes/:id/statut`.
- Traiter les identifiants comme du texte (plus de `Number()` ni `parseInt()`).
