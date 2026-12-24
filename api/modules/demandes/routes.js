import { Router } from 'express'
import mongoose from 'mongoose'
import { ErreurApi } from '../../socle/erreurs.js'
import { verifierId } from '../../socle/ids.js'
import { champsAutorises } from '../../socle/corps.js'
import { lister } from '../../socle/filtres.js'
import { exigerRole } from '../../socle/droits.js'
import { Demande, LIGNES_MAX } from './modele.js'

const routeur = Router()
const salle = exigerRole('serveur', 'gerant', 'admin')

// Lecture seule des collections des autres modules (autorisée par CONTRIBUTING.md).
const lire = (collection, id) => mongoose.connection.collection(collection).findOne({ _id: id })

async function trouver(id) {
  const demande = await Demande.findById(verifierId(id))
  if (!demande) throw new ErreurApi(404, 'Demande introuvable')
  return demande
}

// Le prix est copié depuis le plat : un prix envoyé par le client est refusé.
async function preparerLigne(donnees) {
  const { platId, quantite, remarque } = champsAutorises(donnees, ['platId', 'quantite', 'remarque'])
  const plat = await lire('plats', verifierId(platId, 'platId'))
  if (!plat) throw new ErreurApi(400, 'Plat inconnu', { platId })
  if (!plat.disponible) throw new ErreurApi(409, `« ${plat.nom} » n'est plus disponible`)
  return { platId: plat._id, quantite, remarque, prixUnitaire: plat.prix }
}

// Publique : le client n'a pas de compte. Le statut n'est pas accepté, il vaut toujours « en_attente ».
routeur.post('/demandes', async (req, res) => {
  const { lignes, ...donnees } = champsAutorises(req.body, ['nomClient', 'telephone', 'nbCouverts', 'note', 'lignes'])
  if (!Array.isArray(lignes) || !lignes.length || lignes.length > LIGNES_MAX) {
    throw new ErreurApi(400, 'Données invalides', { lignes: `entre 1 et ${LIGNES_MAX} lignes sont attendues` })
  }
  const preparees = []
  for (const ligne of lignes) preparees.push(await preparerLigne(ligne))
  res.status(201).json(await Demande.create({ ...donnees, lignes: preparees }))
})

// Protégées : les demandes contiennent les noms et téléphones des clients.
routeur.get('/demandes', salle, async (req, res) => {
  res.json(await lister(Demande, req, res, {
    filtres: ['statut'],
    tris: ['creeLe'],
    recherche: ['nomClient', 'telephone'],
    triDefaut: { creeLe: 1 }
  }))
})

routeur.get('/demandes/:id', salle, async (req, res) => {
  res.json(await trouver(req.params.id))
})

// en_attente -> traitee (avec la commande créée) ou refusee. Une demande close ne change plus.
routeur.patch('/demandes/:id', salle, async (req, res) => {
  const { statut, commandeId } = champsAutorises(req.body, ['statut', 'commandeId'])
  if (!['traitee', 'refusee'].includes(statut)) {
    throw new ErreurApi(400, 'Statut invalide', { statut: 'traitee ou refusee' })
  }
  const demande = await trouver(req.params.id)
  const champs = { statut }
  if (statut === 'traitee') {
    champs.commandeId = verifierId(commandeId, 'commandeId')
    if (!await lire('commandes', champs.commandeId)) throw new ErreurApi(400, 'Commande inconnue', { commandeId })
  } else if (commandeId !== undefined) {
    throw new ErreurApi(400, 'Données invalides', { commandeId: 'une demande refusée n\'a pas de commande' })
  }
  // La condition sur le statut évite que deux employés traitent la même demande.
  const modifiee = await Demande.findOneAndUpdate(
    { _id: demande._id, statut: 'en_attente' }, champs, { returnDocument: 'after' }
  )
  if (!modifiee) throw new ErreurApi(409, 'Cette demande a déjà été traitée')
  res.json(modifiee)
})

export default routeur
