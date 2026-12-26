# API Factures — SmartResto, phase 2

Module de Jean-Pierre. API Express, modèles Mongoose et collections
`factures` / `compteursFactures`. Ce document prépare la section à intégrer au
README commun avec le Tech Leader.

## Routes disponibles

Rôles requis pour ces routes : `caissier`, `gerant`, `admin`.
Le middleware JWT du socle vérifie le jeton, le compte actif et le rôle.

| Méthode | Chemin | Fonction | Succès |
| --- | --- | --- | --- |
| GET | /factures | Liste, filtres, recherche, tri et pagination | 200, tableau |
| GET | /factures/:id | Détail d'une facture | 200, objet |
| POST | /factures | Facture d'une commande servie | 201, objet |
| GET | /paiements | Liste filtrable par factureId, mode | 200, tableau |
| POST | /paiements | Enregistrer un paiement | 201 (200 si répétition) |
| PATCH | /factures/:id/cloturer | Reprendre une clôture complète | 200, objet |

Filtres : `commandeId`, `statut`, `numero` (et `id` via le socle).
Recherche : `q` sur le numéro. Tri : `numero`, `creeLe`, `total`, `statut`.
Pagination : `_limit`, `_page` ; en-tête `X-Total-Count`.

Exemple de création (remplacer l'identifiant par une commande servie de test) :

```json
{ "commandeId": "650000000000000000000001", "remisePourcentage": 10 }
```

Exemple illustratif de réponse pour une commande à 15 USD :

```json
{
  "id": "650000000000000000000002",
  "commandeId": "650000000000000000000001",
  "numero": "F-2026-0020",
  "sousTotal": 15,
  "remise": 1.5,
  "taxe": 2.16,
  "total": 15.66,
  "statut": "emise",
  "creeLe": "2026-12-26T10:00:00.000Z"
}
```

L'API calcule tous les montants et la date. La taxe de 16 % s'applique après remise.
Le compteur annuel repose sur `$max` et `$inc` atomique. L'année est déterminée
en UTC+2 (heure de Goma). Les index uniques protègent le numéro et la commande.

Erreurs : 400 pour un champ interdit, un identifiant ou une remise invalide ;
404 si la commande ou la facture n'existe pas ; 409 pour une commande non
servie, sans lignes valides ou déjà facturée. 401 si non identifié, 403 si rôle insuffisant.

## Tests

`npm.cmd test -- tests/factures` exécute les tests unitaires, les tests
d'intégration nécessitant MongoDB sont ignorés par défaut. Pour les activer
sous PowerShell, avec MongoDB local démarré :

```powershell
$env:SMARTRESTO_TEST_MONGO = "1"
npm.cmd test -- tests/factures
Remove-Item Env:SMARTRESTO_TEST_MONGO
```

Les tests d'intégration créent puis suppriment uniquement leur base temporaire
`smartresto_factures_test_...`. Ils ne chargent pas les données de départ
dans la base de développement. Le fichier `factures.http` permet les requêtes
manuelles sur une API lancée localement.

## Paiements et clôture

Exemple de paiement :
```json
{
  "factureId": "650000000000000000000002",
  "montant": 5,
  "mode": "especes",
  "cleIdempotence": "exemple-unique-001"
}
```

L'en-tête `Idempotency-Key` est également accepté ; si les deux sont fournis,
ils doivent être égaux. Ce champ de corps permet d'utiliser le client commun
`useApi` sans modifier le socle. Une clé identifie une intention par facture.
Un résultat de répétition est 200 ; un contenu différent avec la même clé est 409.
Les montants doivent être positifs, avec deux décimales au maximum.

Réponse illustrant un paiement enregistré :
```json
{
  "id": "650000000000000000000003",
  "factureId": "650000000000000000000002",
  "montant": 5,
  "mode": "especes",
  "date": "2026-12-26T11:00:00.000Z"
}
```

Le détail d'une facture ajoute `montantPaye`, `resteAPayer` et
`clotureEnAttente`. Les montants payés sont calculés par agrégation MongoDB
en centimes. Un verrou durable dans la facture sérialise les paiements.
Le verrou n'expire jamais automatiquement ; seule la confirmation de
l'écriture permet de le libérer lors du parcours normal. Un paiement trouvé
par sa clé peut reprendre sa finalisation sans doublon.

Une facture soldée (y compris une remise de 100 %) passe à `payee`
après confirmation de la commande par `PATCH /commandes/:id/statut` avec
le jeton utilisateur. Le module ne modifie pas directement les commandes.
La reprise `PATCH /factures/:id/cloturer` est idempotente. En cas d'échec de
clôture après enregistrement, l'erreur indique `paiementEnregistre` ou
`factureCreee`, l'identifiant et `repriseNecessaire`.

### Réconciliation hors ligne d'une opération incertaine

Si le serveur s'est arrêté avant confirmation d'un paiement, **arrêter
toutes les instances API et tout encaissement**. Un opérateur autorisé peut
réconcilier une seule facture, après avoir vérifié l'environnement cible :
```powershell
node api/modules/factures/reconcilier.js <factureId> --api-arretee
```
Ce script utilise la configuration locale. Il ne crée pas de paiement :
il confirme celui retrouvé ou libère l'intention sans paiement. Redémarrer
l'API puis, selon le résultat, rejouer la même clé ou reprendre la clôture
avec une session valide. Ne jamais lancer le script pendant des écritures.

## Limites de cette étape

L'annulation d'une facture payée reste hors périmètre jusqu'à arbitrage
sur les règlements et rapports. L'intégration Nuxt utilise les pages existantes et le composable useFactures.
L'import destructif doit s'effectuer hors encaissements. Aucun verrou local
ne constitue une transaction avec le module Commandes ; la reprise rend
explicite une clôture incomplète. Les routes de lecture ne renvoient pas
les champs du verrou ni les clés d'idempotence.


## Intégration Nuxt — PR 3

- La liste des factures conserve ses filtres et son design. Les ObjectId sont
  des textes, jamais convertis en nombres.
- La page nouvelle facture n'envoie que commandeId et remisePourcentage.
  Son aperçu est indicatif ; le numéro, la date et le total final proviennent
  de l'API.
- La page de détail affiche la synthèse calculée par le serveur et utilise
  les routes GET /paiements, POST /paiements et PATCH /factures/:id/cloturer.
- La clé d'idempotence, le montant et le mode sont conservés localement dans
  le navigateur jusqu'à confirmation. Après un échec incertain ou une
  actualisation, réessayer la même intention, sans encaisser une deuxième fois.
  Ne pas vider le stockage du navigateur pendant une opération non confirmée.
  Éviter d'encaisser la même facture dans plusieurs onglets simultanément.
- Une clôture en attente est visible à l'écran. Les paiements confirmés
  ne sont jamais supprimés pour résoudre une erreur de clôture.
- L'impression existante est conservée. L'annulation est désactivée avec un
  libellé explicite, en attendant l'arbitrage des remboursements.

### Démonstration isolée

Arrêter l'API locale si elle est déjà en cours d'exécution. Dans un nouveau
terminal PowerShell, depuis la racine du dépôt, choisir une nouvelle base
**uniquement dédiée à la démonstration** :

```powershell
$demo = 'smartresto_demo_' + [guid]::NewGuid().ToString('N')
$env:MONGODB_URI = "mongodb://127.0.0.1:27017/$demo"
npm.cmd run db:import
npm.cmd run api
```

L'import remplace les collections de la base cible. Ce nom aléatoire évite
d'écraser `smartresto`. Garder ce terminal ouvert. Dans un autre terminal :

```powershell
npm.cmd run dev
```

Se connecter avec un compte de démonstration admin ou caissier issu de
`db/employes.json` (ne pas divulguer le mot de passe). Sur les données de
départ connues, la facture F-2026-0019 est émise, à 23,20 USD, sans paiement.
Vérifier les versements 10 USD puis 13,20 USD : solde nul, facture et
commande payées. Vérifier le détail et l'impression. Pour créer une
nouvelle facture, un admin peut servir une commande prête non facturée.

Avant toute livraison : lancer les tests globaux (avec SMARTRESTO_TEST_MONGO=1),
vérifier le démarrage Nuxt et l'API avec une session réelle, et joindre des
captures de la facture, des paiements et des résultats. Le tableau de routes
ci-dessus est la section à reprendre dans le README partagé avec Traoré.
Les rapports d'autres modules doivent eux aussi transmettre le JWT ; leur
adaptation n'est pas effectuée dans ce module.
