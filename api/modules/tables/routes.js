import { Router } from 'express'
import mongoose from 'mongoose'
import { ErreurApi } from '../../socle/erreurs.js'
import { verifierId } from '../../socle/ids.js'
import { champsAutorises } from '../../socle/corps.js'
import { lister } from '../../socle/filtres.js'
import { exigerConnexion, exigerRole } from '../../socle/droits.js'
import { Table, Reservation, STATUTS_RESERVATION } from './modele.js'
import { seChevauchent, aujourdhuiGoma, transitionPermise } from './regles.js'

const routeur = Router()
const gestion = exigerRole('gerant', 'admin')
const salle = exigerRole('serveur', 'gerant', 'admin')
const CHAMPS_TABLE = ['numero', 'capacite', 'zone', 'actif']
const CHAMPS_RESERVATION = ['tableId', 'nomClient', 'telephone', 'nbPersonnes', 'date', 'heure', 'note']
const JOUR = /^\d{4}-\d{2}-\d{2}$/
const HEURE = /^([01]\d|2[0-3]):[0-5]\d$/

async function trouver(Modele, id, nom) {
  const document = await Modele.findById(verifierId(id))
  if (!document) throw new ErreurApi(404, `${nom} introuvable`)
  return document
}

// ---------- Tables ----------

routeur.get('/tables', async (req, res) => {
  res.json(await lister(Table, req, res, {
    filtres: ['zone', 'actif', 'numero'],
    tris: ['numero', 'capacite'],
    triDefaut: { numero: 1 }
  }))
})

// Déclarée avant /tables/:id : sinon Express prendrait « disponibles » pour un identifiant.
routeur.get('/tables/disponibles', async (req, res) => {
  const { date, heure, personnes } = req.query
  const erreurs = {}
  // typeof : ?date=a&date=b arrive en tableau, ?date[$gt]= en objet. Seul du texte validé va à MongoDB.
  if (typeof date !== 'string' || !JOUR.test(date)) erreurs.date = 'format AAAA-MM-JJ attendu'
  if (typeof heure !== 'string' || !HEURE.test(heure)) erreurs.heure = 'format HH:MM attendu'
  const nombre = Number(personnes)
  if (typeof personnes !== 'string' || !Number.isInteger(nombre) || nombre < 1) erreurs.personnes = 'un entier positif est attendu'
  if (Object.keys(erreurs).length) throw new ErreurApi(400, 'Paramètres invalides', erreurs)

  // Cette requête utilise l'index composé { tableId, date, statut }.
  const reservations = await Reservation.find({ date, statut: 'confirmee' }, { tableId: 1, heure: 1 }).lean()
  const prises = reservations.filter((r) => seChevauchent(r.heure, heure)).map((r) => r.tableId)

  res.json(await Table.find({ actif: true, capacite: { $gte: nombre }, _id: { $nin: prises } })
    .sort({ capacite: 1, numero: 1 }).lean())
})

routeur.get('/tables/:id', async (req, res) => {
  res.json(await trouver(Table, req.params.id, 'Table'))
})

routeur.post('/tables', gestion, async (req, res) => {
  res.status(201).json(await Table.create(champsAutorises(req.body, CHAMPS_TABLE)))   // numéro en double : 409
})

routeur.put('/tables/:id', gestion, async (req, res) => {
  const table = await trouver(Table, req.params.id, 'Table')
  table.overwrite({ actif: true, ...champsAutorises(req.body, CHAMPS_TABLE) })   // PUT remplace : actif reprend sa valeur par défaut
  res.json(await table.save())
})

routeur.patch('/tables/:id', gestion, async (req, res) => {
  const table = await trouver(Table, req.params.id, 'Table')
  table.set(champsAutorises(req.body, CHAMPS_TABLE))
  res.json(await table.save())
})

routeur.delete('/tables/:id', gestion, async (req, res) => {
  const table = await trouver(Table, req.params.id, 'Table')
  const aVenir = await Reservation.exists({ tableId: table._id, statut: 'confirmee', date: { $gte: aujourdhuiGoma() } })
  // Lecture seule de la collection du module Commandes.
  const enCours = await mongoose.connection.collection('commandes')
    .findOne({ tableId: table._id, statut: { $nin: ['payee', 'annulee'] } })
  if (aVenir || enCours) {
    throw new ErreurApi(409, 'Cette table a des réservations à venir ou une commande en cours : désactivez-la plutôt (actif: false)')
  }
  await table.deleteOne()
  res.status(204).end()
})

// ---------- Réservations ----------

// Contrôles communs à la création et à la modification : formats, table, capacité, créneau.
async function verifierReservation(reservation) {
  await reservation.validate()                                    // formats et champs obligatoires : 400
  const table = await Table.findById(reservation.tableId)
  if (!table || !table.actif) throw new ErreurApi(400, 'Données invalides', { tableId: 'table inconnue ou inactive' })
  if (reservation.nbPersonnes > table.capacite) {
    throw new ErreurApi(400, 'Table trop petite', { nbPersonnes: `${table.capacite} places au maximum à la table ${table.numero}` })
  }
  if (reservation.statut !== 'confirmee') return                 // une réservation close ne bloque rien

  // _id différent : une réservation modifiée n'entre pas en conflit avec elle-même.
  const memeJour = await Reservation.find({
    tableId: reservation.tableId, date: reservation.date, statut: 'confirmee', _id: { $ne: reservation._id }
  }).lean()
  const conflit = memeJour.find((r) => seChevauchent(r.heure, reservation.heure))
  if (conflit) {
    throw new ErreurApi(409, `La table ${table.numero} est déjà réservée à ${conflit.heure} ce jour-là`, { heure: conflit.heure })
  }
}

function refuserDatePassee(date) {
  // Deux textes AAAA-MM-JJ se comparent dans l'ordre chronologique.
  if (typeof date === 'string' && date < aujourdhuiGoma()) {
    throw new ErreurApi(400, 'Données invalides', { date: 'la date est passée' })
  }
}

// Modification (PUT ou PATCH) : seule une réservation confirmée se modifie, et son statut ne fait que se clore.
async function preparerModification(req, remplacer) {
  const donnees = champsAutorises(req.body, [...CHAMPS_RESERVATION, 'statut'])
  const reservation = await trouver(Reservation, req.params.id, 'Réservation')
  if (reservation.statut !== 'confirmee') {
    throw new ErreurApi(409, `Réservation ${reservation.statut} : elle ne peut plus être modifiée`)
  }
  if (donnees.statut !== undefined && !STATUTS_RESERVATION.includes(donnees.statut)) {
    throw new ErreurApi(400, 'Données invalides', { statut: STATUTS_RESERVATION.join(', ') })
  }
  if (donnees.statut !== undefined && !transitionPermise(reservation.statut, donnees.statut)) {
    throw new ErreurApi(409, `Statut ${reservation.statut} vers ${donnees.statut} interdit`)
  }
  if (donnees.tableId !== undefined) donnees.tableId = verifierId(donnees.tableId, 'tableId')
  if (donnees.date !== undefined && donnees.date !== reservation.date) refuserDatePassee(donnees.date)
  if (remplacer) reservation.overwrite({ statut: reservation.statut, note: '', ...donnees })
  else reservation.set(donnees)
  await verifierReservation(reservation)
  return reservation.save()
}

// Protégée : la liste contient les noms et téléphones des clients.
routeur.get('/reservations', exigerConnexion, async (req, res) => {
  res.json(await lister(Reservation, req, res, {
    filtres: ['tableId', 'date', 'statut'],
    tris: ['date', 'heure', 'nbPersonnes'],
    recherche: ['nomClient', 'telephone'],
    triDefaut: { date: 1, heure: 1 }
  }))
})

routeur.get('/reservations/:id', exigerConnexion, async (req, res) => {
  res.json(await trouver(Reservation, req.params.id, 'Réservation'))
})

// Publique : le client réserve depuis /reserver. Le statut n'est pas accepté, il vaut toujours « confirmee ».
routeur.post('/reservations', async (req, res) => {
  const donnees = champsAutorises(req.body, CHAMPS_RESERVATION)
  if (donnees.tableId !== undefined) donnees.tableId = verifierId(donnees.tableId, 'tableId')
  refuserDatePassee(donnees.date)
  const reservation = new Reservation(donnees)
  await verifierReservation(reservation)
  res.status(201).json(await reservation.save())
})

routeur.put('/reservations/:id', salle, async (req, res) => {
  res.json(await preparerModification(req, true))
})

routeur.patch('/reservations/:id', salle, async (req, res) => {
  res.json(await preparerModification(req, false))
})

routeur.delete('/reservations/:id', gestion, async (req, res) => {
  const reservation = await trouver(Reservation, req.params.id, 'Réservation')
  await reservation.deleteOne()
  res.status(204).end()
})

export default routeur
