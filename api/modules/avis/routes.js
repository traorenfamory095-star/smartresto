import { Router } from 'express'
import mongoose from 'mongoose'
import { ErreurApi } from '../../socle/erreurs.js'
import { verifierId } from '../../socle/ids.js'
import { champsAutorises } from '../../socle/corps.js'
import { lister } from '../../socle/filtres.js'
import { exigerConnexion, exigerRole } from '../../socle/droits.js'
import { Avis, STATUTS_AVIS } from './modele.js'

const routeur = Router()

const estModerateur = (req) => ['gerant', 'admin'].includes(req.utilisateur?.role)

// Interroge en lecture seule une collection gérée par le module d'un autre collègue, sans importer son modèle.
const lire = (collection, filtre) => mongoose.connection.collection(collection).findOne(filtre)

routeur.get('/avis', async (req, res) => {
  const query = estModerateur(req) ? req.query : { ...req.query, statut: 'visible' }
  res.json(await lister(Avis, { query }, res, {
    filtres: ['platId', 'statut', 'note'],
    tris: ['note', 'creeLe'],
    recherche: ['nomClient', 'commentaire'],
    triDefaut: { creeLe: -1 }
  }))
})

routeur.get('/avis/resume', async (req, res) => {
  const resume = await Avis.aggregate([
    { $match: { statut: 'visible' } },
    { $group: { _id: '$platId', moyenne: { $avg: '$note' }, nombre: { $sum: 1 } } },
    { $project: { _id: 0, platId: '$_id', moyenne: { $round: ['$moyenne', 1] }, nombre: 1 } },
    { $sort: { moyenne: -1, nombre: -1 } }
  ])
  res.json(resume)
})

routeur.get('/avis/:id', async (req, res) => {
  const avis = await Avis.findById(verifierId(req.params.id))
  if (!avis || (avis.statut !== 'visible' && !estModerateur(req))) {
    throw new ErreurApi(404, 'Avis introuvable')
  }
  res.json(avis)
})

routeur.post('/avis', exigerConnexion, async (req, res) => {
  const corps = champsAutorises(req.body, ['platId', 'commandeId', 'nomClient', 'note', 'commentaire'])
  const donnees = {
    platId: verifierId(corps.platId, 'platId'),
    nomClient: corps.nomClient,
    note: corps.note,
    commentaire: corps.commentaire
  }
  if (!await lire('plats', { _id: donnees.platId })) {
    throw new ErreurApi(400, 'Plat inconnu', { platId: corps.platId })
  }
  if (corps.commandeId !== undefined && corps.commandeId !== null && corps.commandeId !== '') {
    donnees.commandeId = verifierId(corps.commandeId, 'commandeId')
    const commande = await lire('commandes', { _id: donnees.commandeId })
    if (!commande) throw new ErreurApi(400, 'Commande inconnue', { commandeId: corps.commandeId })
    if (commande.statut !== 'payee') {
      throw new ErreurApi(409, 'Impossible de noter une commande non payée')
    }
    const ligne = await lire('lignesCommande', { commandeId: donnees.commandeId, platId: donnees.platId })
    if (!ligne) {
      throw new ErreurApi(400, 'Ce plat ne fait pas partie de cette commande', { platId: corps.platId })
    }
  }
  const cree = await Avis.create(donnees)
  res.status(201).json(cree)
})

routeur.patch('/avis/:id', exigerRole('gerant', 'admin'), async (req, res) => {
  const { statut } = champsAutorises(req.body, ['statut'])
  if (!STATUTS_AVIS.includes(statut)) {
    throw new ErreurApi(400, 'Statut invalide', { statut: 'Les valeurs autorisées sont visible ou masque' })
  }
  const modifie = await Avis.findByIdAndUpdate(
    verifierId(req.params.id),
    { statut },
    { returnDocument: 'after', runValidators: true }
  )
  if (!modifie) throw new ErreurApi(404, 'Avis introuvable')
  res.json(modifie)
})

routeur.delete('/avis/:id', exigerRole('admin'), async (req, res) => {
  const supprime = await Avis.findByIdAndDelete(verifierId(req.params.id))
  if (!supprime) throw new ErreurApi(404, 'Avis introuvable')
  res.status(204).end()
})

export default routeur
