import { Router } from 'express'
import mongoose from 'mongoose'
import { ErreurApi } from '../../socle/erreurs.js'
import { verifierId } from '../../socle/ids.js'
import { champsAutorises } from '../../socle/corps.js'
import { lister } from '../../socle/filtres.js'
import { exigerConnexion, exigerRole } from '../../socle/droits.js'
import { Commande, LigneCommande, STATUTS_CUISINE } from './modele.js'
import { verifierRole, verifierTransition } from './regles.js'

const routeur = Router()
const salle = exigerRole('serveur', 'gerant', 'admin')

// Lecture seule des collections des collègues (autorisée par CONTRIBUTING.md).
const lire = (collection, id) => mongoose.connection.collection(collection).findOne({ _id: id })

async function trouver(Modele, id, nom) {
  const document = await Modele.findById(verifierId(id))
  if (!document) throw new ErreurApi(404, `${nom} introuvable`)
  return document
}

async function verifierTable(valeur, commandeExclue) {
  const tableId = verifierId(valeur, 'tableId')
  const table = await lire('tables', tableId)
  if (!table || table.actif === false) throw new ErreurApi(400, 'Table inconnue ou inactive', { tableId: valeur })
  const occupee = await Commande.exists({
    tableId,
    statut: { $nin: ['payee', 'annulee'] },
    ...(commandeExclue && { _id: { $ne: commandeExclue } })
  })
  if (occupee) throw new ErreurApi(409, 'Cette table a déjà une commande en cours')
  return tableId
}

// Valide une ligne et copie le prix depuis le plat : le prix envoyé par le client est refusé.
async function preparerLigne(donnees) {
  const { platId, quantite, remarque } = champsAutorises(donnees, ['platId', 'quantite', 'remarque'])
  const plat = await lire('plats', verifierId(platId, 'platId'))
  if (!plat) throw new ErreurApi(400, 'Plat inconnu', { platId })
  if (!plat.disponible) throw new ErreurApi(409, `« ${plat.nom} » n'est pas disponible`)
  return { platId: plat._id, quantite, remarque, prixUnitaire: plat.prix }
}

async function exigerEnAttente(commandeId) {
  const commande = await trouver(Commande, String(commandeId), 'Commande')
  if (commande.statut !== 'en_attente') {
    throw new ErreurApi(409, 'La commande n\'est plus modifiable : elle n\'est pas en attente')
  }
}

// ---------- Commandes ----------

routeur.get('/commandes', exigerConnexion, async (req, res) => {
  res.json(await lister(Commande, req, res, {
    filtres: ['tableId', 'serveurId', 'statut'],
    tris: ['creeLe', 'statut', 'nbCouverts'],
    recherche: ['note']
  }))
})

// Noms des employés qui ont pris des commandes, et rien d'autre : /employes (e-mails, rôles) reste
// réservé à la gestion. Déclarée avant /commandes/:id, sinon « serveurs » serait pris pour un identifiant.
routeur.get('/commandes/serveurs', exigerConnexion, async (req, res) => {
  const ids = await Commande.distinct('serveurId')
  res.json(await mongoose.connection.collection('employes')
    .find({ _id: { $in: ids } }, { projection: { nom: 1 } }).sort({ nom: 1 }).toArray())
})

routeur.get('/commandes/:id', exigerConnexion, async (req, res) => {
  res.json(await trouver(Commande, req.params.id, 'Commande'))
})

routeur.post('/commandes', salle, async (req, res) => {
  const { tableId, serveurId, nbCouverts, note, lignes } =
    champsAutorises(req.body, ['tableId', 'serveurId', 'nbCouverts', 'note', 'lignes'])
  if (!Array.isArray(lignes) || !lignes.length) {
    throw new ErreurApi(400, 'Données invalides', { lignes: 'au moins une ligne est requise' })
  }
  const serveur = verifierId(serveurId ?? req.utilisateur.id, 'serveurId')
  if (!await lire('employes', serveur)) throw new ErreurApi(400, 'Serveur inconnu')

  const commande = new Commande({ tableId: await verifierTable(tableId), serveurId: serveur, nbCouverts, note })
  await commande.validate()
  const preparees = []
  for (const donnees of lignes) {
    const ligne = new LigneCommande({ ...await preparerLigne(donnees), commandeId: commande._id })
    await ligne.validate()
    preparees.push(ligne)
  }

  // Pas de transaction sur un MongoDB local : on annule à la main si une écriture échoue.
  try {
    await commande.save()
    await LigneCommande.insertMany(preparees)
  } catch (erreur) {
    await LigneCommande.deleteMany({ commandeId: commande._id })
    await Commande.deleteOne({ _id: commande._id })
    throw erreur
  }
  res.status(201).json({ ...commande.toObject(), lignes: preparees.map((l) => l.toObject()) })
})

routeur.patch('/commandes/:id', salle, async (req, res) => {
  const corps = champsAutorises(req.body, ['tableId', 'nbCouverts', 'note'])
  const commande = await trouver(Commande, req.params.id, 'Commande')
  await exigerEnAttente(commande._id)
  if (corps.tableId !== undefined) corps.tableId = await verifierTable(corps.tableId, commande._id)
  commande.set(corps)
  res.json(await commande.save())
})

// Les rôles dépendent du statut demandé : ils sont vérifiés dans verifierTransition.
routeur.patch('/commandes/:id/statut', exigerConnexion, async (req, res) => {
  const { statut } = champsAutorises(req.body, ['statut'])
  const commande = await trouver(Commande, req.params.id, 'Commande')
  verifierTransition(commande.statut, statut, req.utilisateur.role)
  // La condition sur l'ancien statut évite que deux requêtes simultanées se marchent dessus.
  const modifiee = await Commande.findOneAndUpdate(
    { _id: commande._id, statut: commande.statut },
    { statut },
    { returnDocument: 'after' }
  )
  if (!modifiee) throw new ErreurApi(409, 'La commande vient d\'être modifiée, rechargez-la')
  res.json(modifiee)
})

// ---------- Lignes de commande ----------

routeur.get('/lignesCommande', exigerConnexion, async (req, res) => {
  res.json(await lister(LigneCommande, req, res, {
    filtres: ['commandeId', 'platId', 'statutCuisine'],
    tris: ['quantite'],
    recherche: ['remarque']
  }))
})

routeur.get('/lignesCommande/:id', exigerConnexion, async (req, res) => {
  res.json(await trouver(LigneCommande, req.params.id, 'Ligne'))
})

routeur.post('/lignesCommande', salle, async (req, res) => {
  const { commandeId, ...donnees } = req.body ?? {}
  const id = verifierId(commandeId, 'commandeId')
  await exigerEnAttente(id)
  res.status(201).json(await LigneCommande.create({ ...await preparerLigne(donnees), commandeId: id }))
})

// statutCuisine : cuisine. quantite et remarque : salle, tant que la commande est en attente.
routeur.patch('/lignesCommande/:id', exigerConnexion, async (req, res) => {
  const corps = champsAutorises(req.body, ['statutCuisine', 'quantite', 'remarque'])
  const ligne = await trouver(LigneCommande, req.params.id, 'Ligne')

  if (corps.quantite !== undefined || corps.remarque !== undefined) {
    verifierRole(req.utilisateur.role, 'serveur')
    await exigerEnAttente(ligne.commandeId)
  }
  if (corps.statutCuisine !== undefined) {
    verifierRole(req.utilisateur.role, 'cuisinier')
    const nouveau = STATUTS_CUISINE.indexOf(corps.statutCuisine)
    if (nouveau < 0) throw new ErreurApi(400, 'Statut cuisine inconnu', { statutCuisine: corps.statutCuisine })
    const commande = await trouver(Commande, String(ligne.commandeId), 'Commande')
    if (!['en_attente', 'en_preparation'].includes(commande.statut)) {
      throw new ErreurApi(409, `Commande ${commande.statut} : la cuisine ne peut plus la modifier`)
    }
    if (nouveau < STATUTS_CUISINE.indexOf(ligne.statutCuisine)) {
      throw new ErreurApi(409, 'Une ligne ne peut pas revenir en arrière')
    }
  }
  ligne.set(corps)
  res.json(await ligne.save())
})

routeur.delete('/lignesCommande/:id', salle, async (req, res) => {
  const ligne = await trouver(LigneCommande, req.params.id, 'Ligne')
  await exigerEnAttente(ligne.commandeId)
  if (await LigneCommande.countDocuments({ commandeId: ligne.commandeId }) === 1) {
    throw new ErreurApi(409, 'Dernière ligne : annulez plutôt la commande')
  }
  await ligne.deleteOne()
  res.status(204).end()
})

export default routeur
