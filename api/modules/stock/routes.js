import { Router } from 'express'
import mongoose from 'mongoose'
import { ErreurApi } from '../../socle/erreurs.js'
import { verifierId } from '../../socle/ids.js'
import { champsAutorises } from '../../socle/corps.js'
import { lister } from '../../socle/filtres.js'
import { exigerConnexion, exigerRole } from '../../socle/droits.js'
import { Ingredient, MouvementStock } from './modele.js'
import { creerMouvement } from './controleur.js'

const routeur = Router()
const ecriture = exigerRole('admin', 'gerant')


const CHAMPS = ['nom', 'unite', 'seuilAlerte', 'prixUnitaire', 'fournisseurId']


const lire = (collection, id) => mongoose.connection.collection(collection).findOne({ _id: id })

async function trouver(Modele, id, nom) {
  const document = await Modele.findById(verifierId(id))
  if (!document) throw new ErreurApi(404, `${nom} introuvable`)
  return document
}

async function verifierFournisseur(valeur) {
  const id = verifierId(valeur, 'fournisseurId')
  if (!await lire('fournisseurs', id)) {
    throw new ErreurApi(400, 'Fournisseur inconnu', { fournisseurId: valeur })
  }
  return id
}


routeur.get('/ingredients/alertes', exigerConnexion, async (req, res) => {
  res.json(await Ingredient.find({ $expr: { $lte: ['$stock', '$seuilAlerte'] } }).sort({ nom: 1 }))
})

routeur.get('/ingredients', exigerConnexion, async (req, res) => {
  res.json(await lister(Ingredient, req, res, {
    filtres: ['fournisseurId'],
    tris: ['nom', 'stock', 'seuilAlerte', 'prixUnitaire'],
    recherche: ['nom']
  }))
})

routeur.get('/ingredients/:id', exigerConnexion, async (req, res) => {
  res.json(await trouver(Ingredient, req.params.id, 'Ingrédient'))
})

routeur.post('/ingredients', ecriture, async (req, res) => {
  const donnees = champsAutorises(req.body, [...CHAMPS, 'stock'])
  donnees.fournisseurId = await verifierFournisseur(donnees.fournisseurId)
  res.status(201).json(await Ingredient.create(donnees))
})


routeur.put('/ingredients/:id', ecriture, async (req, res) => {
  const corps = champsAutorises(req.body, CHAMPS)
  const manquants = CHAMPS.filter((champ) => corps[champ] === undefined)
  if (manquants.length) {
    throw new ErreurApi(400, 'Données invalides',
      Object.fromEntries(manquants.map((champ) => [champ, 'obligatoire'])))
  }
  const ingredient = await trouver(Ingredient, req.params.id, 'Ingrédient')
  corps.fournisseurId = await verifierFournisseur(corps.fournisseurId)
  ingredient.set(corps)
  res.json(await ingredient.save())
})


routeur.patch('/ingredients/:id', ecriture, async (req, res) => {
  const corps = champsAutorises(req.body, CHAMPS)
  const ingredient = await trouver(Ingredient, req.params.id, 'Ingrédient')
  if (corps.fournisseurId !== undefined) corps.fournisseurId = await verifierFournisseur(corps.fournisseurId)
  ingredient.set(corps)
  res.json(await ingredient.save())
})

routeur.delete('/ingredients/:id', ecriture, async (req, res) => {
  const ingredient = await trouver(Ingredient, req.params.id, 'Ingrédient')
  if (await MouvementStock.exists({ ingredientId: ingredient._id })) {
    throw new ErreurApi(409, 'Cet ingrédient a des mouvements, suppression impossible')
  }
  await ingredient.deleteOne()
  res.status(204).end()
})

routeur.get('/mouvementsStock', exigerConnexion, async (req, res) => {
  res.json(await lister(MouvementStock, req, res, {
    filtres: ['ingredientId', 'type'],
    tris: ['date', 'quantite'],
    recherche: ['motif']
  }))
})

routeur.get('/mouvementsStock/:id', exigerConnexion, async (req, res) => {
  res.json(await trouver(MouvementStock, req.params.id, 'Mouvement'))
})

routeur.post('/mouvementsStock', ecriture, creerMouvement)

export default routeur
