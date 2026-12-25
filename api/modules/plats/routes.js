import { Router } from 'express'
import mongoose from 'mongoose'
import { ErreurApi } from '../../socle/erreurs.js'
import { verifierId } from '../../socle/ids.js'
import { champsAutorises } from '../../socle/corps.js'
import { lister } from '../../socle/filtres.js'
import { exigerRole } from '../../socle/droits.js'
import { Plat } from './modele.js'

const routeur = Router()
const ecriture = exigerRole('gerant', 'admin')
const CHAMPS = ['categorieId', 'nom', 'description', 'prix', 'tempsPreparationMin', 'disponible', 'imageUrl']
const CHAMPS_OBLIGATOIRE_CREATION = ['categorieId', 'nom', 'prix', 'tempsPreparationMin']

async function trouver(id) {
  const plat = await Plat.findById(verifierId(id))
  if (!plat) throw new ErreurApi(404, 'Plat introuvable')
  return plat
}

async function verifierCategorie(categorieId) {
  const id = verifierId(categorieId, 'categorieId')
  const categorie = await mongoose.connection.collection('categories').findOne({ _id: id })
  if (!categorie) throw new ErreurApi(400, 'Catégorie inconnue', { categorieId })
  return id
}

function verifierCorps(corps, complet = false) {
  if (complet) {
    const manquants = CHAMPS_OBLIGATOIRE_CREATION.filter((champ) => corps[champ] === undefined)
    if (manquants.length) {
      throw new ErreurApi(400, 'Données invalides',
        Object.fromEntries(manquants.map((champ) => [champ, 'obligatoire'])))
    }
  }

  if (corps.categorieId !== undefined) corps.categorieId = String(corps.categorieId)
  if (corps.prix !== undefined) corps.prix = Number(corps.prix)
  if (corps.tempsPreparationMin !== undefined) corps.tempsPreparationMin = Number(corps.tempsPreparationMin)

  if (corps.prix !== undefined && (!Number.isFinite(corps.prix) || corps.prix <= 0)) {
    throw new ErreurApi(400, 'Prix invalide', { prix: 'strictement supérieur à 0' })
  }
  if (corps.tempsPreparationMin !== undefined &&
      (!Number.isInteger(corps.tempsPreparationMin) || corps.tempsPreparationMin < 1)) {
    throw new ErreurApi(400, 'Temps de préparation invalide',
      { tempsPreparationMin: 'nombre entier positif attendu' })
  }
  if (corps.disponible !== undefined && typeof corps.disponible !== 'boolean') {
    throw new ErreurApi(400, 'Disponibilité invalide', { disponible: 'booléen attendu' })
  }
  return corps
}

routeur.get('/plats', async (req, res) => {
  res.json(await lister(Plat, req, res, {
    filtres: ['categorieId', 'disponible'],
    tris: ['prix', 'nom', 'tempsPreparationMin'],
    recherche: ['nom'],
    triDefaut: { nom: 1 }
  }))
})

routeur.get('/plats/:id', async (req, res) => {
  res.json(await trouver(req.params.id))
})

routeur.post('/plats', ecriture, async (req, res) => {
  const corps = verifierCorps(champsAutorises(req.body, CHAMPS), true)
  corps.categorieId = await verifierCategorie(corps.categorieId)
  const plat = await Plat.create(corps)
  res.status(201).json(plat)
})

routeur.put('/plats/:id', ecriture, async (req, res) => {
  const corps = verifierCorps(champsAutorises(req.body, CHAMPS), true)
  corps.categorieId = await verifierCategorie(corps.categorieId)
  const plat = await trouver(req.params.id)
  plat.overwrite(corps)
  await plat.save()
  res.json(plat)
})

routeur.patch('/plats/:id', ecriture, async (req, res) => {
  const corps = verifierCorps(champsAutorises(req.body, CHAMPS))
  if (corps.categorieId !== undefined) corps.categorieId = await verifierCategorie(corps.categorieId)
  const plat = await trouver(req.params.id)
  plat.set(corps)
  await plat.save()
  res.json(plat)
})

routeur.delete('/plats/:id', ecriture, async (req, res) => {
  const plat = await trouver(req.params.id)
  const ligne = await mongoose.connection.collection('lignesCommande').findOne({ platId: plat._id })
  if (ligne) {
    throw new ErreurApi(409, 'Ce plat figure dans une ligne de commande : suppression impossible')
  }
  await plat.deleteOne()
  res.status(204).end()
})

export default routeur
