import { Router } from 'express'
import mongoose from 'mongoose'
import { ErreurApi } from '../../socle/erreurs.js'
import { verifierId } from '../../socle/ids.js'
import { champsAutorises } from '../../socle/corps.js'
import { exigerRole } from '../../socle/droits.js'
import { appelApi } from '../../socle/appelInterne.js'

const routeur = Router()
const cuisine = exigerRole('cuisinier', 'gerant', 'admin')

// La cuisine n'a aucune collection : elle lit celles des autres, et n'écrit que par appelApi.
const collection = (nom) => mongoose.connection.collection(nom)

const LIGNE_SUIVANTE = { en_attente: 'en_preparation', en_preparation: 'prete' }

function verifierStatut(valeur, champ) {
  if (!['en_preparation', 'prete'].includes(valeur)) {
    throw new ErreurApi(400, 'Statut invalide', { [champ]: 'en_preparation ou prete' })
  }
}

// Avance la commande par la route des commandes, qui garantit le cycle de vie. Si un autre
// cuisinier vient de faire le même changement, le 409 est ignoré : le résultat voulu est atteint.
async function avancerCommande(req, commandeId, statut) {
  try {
    return await appelApi(req, 'PATCH', `/commandes/${commandeId}/statut`, { statut })
  } catch (erreur) {
    if (erreur.statut !== 409) throw erreur
    const commande = await collection('commandes').findOne({ _id: commandeId })
    if (commande?.statut !== statut) throw erreur
    return commande
  }
}

// Commandes à préparer, les plus anciennes d'abord. ?avecPretes=true ajoute celles à servir.
routeur.get('/cuisine/file', cuisine, async (req, res) => {
  const { avecPretes, ...inconnus } = req.query
  if (Object.keys(inconnus).length || ![undefined, 'true', 'false'].includes(avecPretes)) {
    throw new ErreurApi(400, 'Paramètres invalides', { avecPretes: 'seul paramètre accepté : true ou false' })
  }
  const statuts = ['en_attente', 'en_preparation', ...(avecPretes === 'true' ? ['prete'] : [])]

  // Un $lookup renvoie toujours un tableau : il est rangé sous un nom provisoire (tables, plats),
  // puis son premier élément devient l'objet attendu par l'écran (table, plat).
  res.json(await collection('commandes').aggregate([
    { $match: { statut: { $in: statuts } } },
    { $sort: { creeLe: 1, _id: 1 } },
    { $lookup: { from: 'tables', localField: 'tableId', foreignField: '_id', as: 'tables' } },
    {
      $lookup: {
        from: 'lignesCommande',
        localField: '_id',
        foreignField: 'commandeId',
        as: 'lignes',
        pipeline: [
          { $sort: { _id: 1 } },
          { $lookup: { from: 'plats', localField: 'platId', foreignField: '_id', as: 'plats' } },
          {
            $project: {
              commandeId: 1, platId: 1, quantite: 1, statutCuisine: 1, remarque: 1,
              plat: { nom: { $first: '$plats.nom' }, tempsPreparationMin: { $first: '$plats.tempsPreparationMin' } }
            }
          }
        ]
      }
    },
    {
      $project: {
        tableId: 1, statut: 1, creeLe: 1, note: 1, nbCouverts: 1, lignes: 1,
        table: { numero: { $first: '$tables.numero' } },
        lignesPretes: {
          $size: { $filter: { input: '$lignes', cond: { $eq: ['$$this.statutCuisine', 'prete'] } } }
        }
      }
    }
  ]).toArray())
})

// Avance une ligne. La commande suit : elle démarre avec sa première ligne et devient prête avec la dernière.
routeur.patch('/cuisine/lignes/:id', cuisine, async (req, res) => {
  const { statutCuisine } = champsAutorises(req.body, ['statutCuisine'])
  verifierStatut(statutCuisine, 'statutCuisine')
  const ligne = await collection('lignesCommande').findOne({ _id: verifierId(req.params.id) })
  if (!ligne) throw new ErreurApi(404, 'Ligne introuvable')
  const { commandeId } = ligne
  const commande = await collection('commandes').findOne({ _id: commandeId })
  if (!commande) throw new ErreurApi(404, 'Commande introuvable')
  if (LIGNE_SUIVANTE[ligne.statutCuisine] !== statutCuisine) {
    throw new ErreurApi(409, `Une ligne « ${ligne.statutCuisine} » ne peut pas passer à « ${statutCuisine} »`)
  }

  // La commande d'abord : si la suite échoue, « en préparation » reste un état valide.
  if (commande.statut === 'en_attente') await avancerCommande(req, commandeId, 'en_preparation')
  const modifiee = await appelApi(req, 'PATCH', `/lignesCommande/${ligne._id}`, { statutCuisine })

  const restantes = await collection('lignesCommande')
    .countDocuments({ commandeId, statutCuisine: { $ne: 'prete' } })
  const commandePrete = restantes === 0 ? await avancerCommande(req, commandeId, 'prete') : null
  res.json({ ligne: modifiee, commande: commandePrete })
})

// Boutons « Démarrer » et « Marquer prête » du ticket.
routeur.patch('/cuisine/commandes/:id', cuisine, async (req, res) => {
  const { statut } = champsAutorises(req.body, ['statut'])
  verifierStatut(statut, 'statut')
  const commandeId = verifierId(req.params.id)
  if (!await collection('commandes').findOne({ _id: commandeId })) throw new ErreurApi(404, 'Commande introuvable')

  const lignes = await collection('lignesCommande').find({ commandeId }).toArray()
  if (!lignes.length) throw new ErreurApi(409, 'Cette commande ne contient aucune ligne')
  if (statut === 'prete' && lignes.some((ligne) => ligne.statutCuisine !== 'prete')) {
    throw new ErreurApi(409, 'Toutes les lignes doivent être prêtes avant de terminer la commande')
  }
  res.json(await appelApi(req, 'PATCH', `/commandes/${commandeId}/statut`, { statut }))
})

export default routeur
