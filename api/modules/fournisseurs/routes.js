import { Router } from 'express'
import mongoose from 'mongoose'
import { ErreurApi } from '../../socle/erreurs.js'
import { verifierId } from '../../socle/ids.js'
import { champsAutorises } from '../../socle/corps.js'
import { lister } from '../../socle/filtres.js'
import { exigerConnexion, exigerRole } from '../../socle/droits.js'
import { appelApi } from '../../socle/appelInterne.js'
import { Fournisseur, Approvisionnement } from './modele.js'

const routeur = Router()
const ecriture = exigerRole('admin', 'gerant')
const FORMAT_DATE = /^\d{4}-\d{2}-\d{2}$/

function verifierDateCalendrier(valeur, champ) {
  if (valeur === null) return valeur
  const date = typeof valeur === 'string' && FORMAT_DATE.test(valeur)
    ? new Date(`${valeur}T00:00:00.000Z`)
    : null
  if (!date || Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== valeur) {
    throw new ErreurApi(400, `Date invalide : ${champ}`, { [champ]: 'format AAAA-MM-JJ attendu' })
  }
  return valeur
}

function dateGomaAujourdhui() {
  return new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString().slice(0, 10)
}

async function trouver(Modele, id, nom) {
  const document = await Modele.findById(verifierId(id))
  if (!document) throw new ErreurApi(404, `${nom} introuvable`)
  return document
}

async function fournisseurExiste(id) {
  return Fournisseur.exists({ _id: id })
}

async function lireIngredient(id) {
  return mongoose.connection.collection('ingredients').findOne({ _id: id })
}

async function validerLignes(fournisseurId, lignes) {
  if (!Array.isArray(lignes) || lignes.length === 0) {
    throw new ErreurApi(400, 'Ajoutez au moins une ligne')
  }

  const preparees = []
  for (const [index, ligne] of lignes.entries()) {
    const donnees = champsAutorises(ligne ?? {}, ['ingredientId', 'quantite', 'prixUnitaire'])
    const ingredientId = verifierId(donnees.ingredientId, `lignes.${index}.ingredientId`)
    const quantite = Number(donnees.quantite)
    const prixUnitaire = Number(donnees.prixUnitaire)

    if (!Number.isFinite(quantite) || quantite <= 0) {
      throw new ErreurApi(400, 'Quantite invalide', { [`lignes.${index}.quantite`]: 'strictement positive' })
    }
    if (!Number.isFinite(prixUnitaire) || prixUnitaire < 0) {
      throw new ErreurApi(400, 'Prix unitaire invalide', { [`lignes.${index}.prixUnitaire`]: 'positif ou nul' })
    }

    const ingredient = await lireIngredient(ingredientId)
    if (!ingredient) {
      throw new ErreurApi(400, 'Ingredient inconnu', { [`lignes.${index}.ingredientId`]: donnees.ingredientId })
    }
    if (String(ingredient.fournisseurId) !== String(fournisseurId)) {
      throw new ErreurApi(400, 'Cet ingredient n appartient pas au fournisseur', {
        [`lignes.${index}.ingredientId`]: donnees.ingredientId
      })
    }
    preparees.push({ ingredientId, quantite, prixUnitaire })
  }
  return preparees
}

// Fournisseurs
routeur.get('/fournisseurs', exigerConnexion, async (req, res) => {
  res.json(await lister(Fournisseur, req, res, {
    filtres: ['categorie'],
    tris: ['nom', 'categorie'],
    recherche: ['nom', 'contact', 'email']
  }))
})

routeur.get('/fournisseurs/:id', exigerConnexion, async (req, res) => {
  res.json(await trouver(Fournisseur, req.params.id, 'Fournisseur'))
})

routeur.post('/fournisseurs', ecriture, async (req, res) => {
  const corps = champsAutorises(req.body, ['nom', 'categorie', 'contact', 'telephone', 'email', 'adresse'])
  const fournisseur = await Fournisseur.create(corps)
  res.status(201).json(fournisseur)
})

routeur.put('/fournisseurs/:id', ecriture, async (req, res) => {
  const corps = champsAutorises(req.body, ['nom', 'categorie', 'contact', 'telephone', 'email', 'adresse'])
  const fournisseur = await trouver(Fournisseur, req.params.id, 'Fournisseur')
  fournisseur.set(corps)
  res.json(await fournisseur.save())
})

routeur.patch('/fournisseurs/:id', ecriture, async (req, res) => {
  const corps = champsAutorises(req.body, ['nom', 'categorie', 'contact', 'telephone', 'email', 'adresse'])
  const fournisseur = await trouver(Fournisseur, req.params.id, 'Fournisseur')
  fournisseur.set(corps)
  res.json(await fournisseur.save())
})

routeur.delete('/fournisseurs/:id', ecriture, async (req, res) => {
  const fournisseur = await trouver(Fournisseur, req.params.id, 'Fournisseur')
  if (await Approvisionnement.exists({ fournisseurId: fournisseur._id })) {
    throw new ErreurApi(409, 'Ce fournisseur a des approvisionnements, suppression impossible')
  }
  await fournisseur.deleteOne()
  res.status(204).end()
})

// Approvisionnements
routeur.get('/approvisionnements', exigerConnexion, async (req, res) => {
  res.json(await lister(Approvisionnement, req, res, {
    filtres: ['fournisseurId', 'statut'],
    tris: ['dateCommande', 'dateReception', 'statut'],
    recherche: []
  }))
})

routeur.patch('/approvisionnements/:id/recevoir', ecriture, async (req, res) => {
  const approvisionnement = await trouver(Approvisionnement, req.params.id, 'Approvisionnement')
  if (approvisionnement.statut === 'recue') {
    throw new ErreurApi(409, 'Cet approvisionnement est deja recu')
  }
  if (approvisionnement.statut !== 'commande') {
    throw new ErreurApi(409, 'Cet approvisionnement ne peut pas etre recu')
  }

  const verrouille = await Approvisionnement.findOneAndUpdate(
    { _id: approvisionnement._id, statut: 'commande' },
    { statut: 'a_verifier' },
    { returnDocument: 'after' }
  )
  if (!verrouille) throw new ErreurApi(409, 'Cet approvisionnement vient d etre modifie')

  const mouvementsCrees = []
  let echecRetourArriere = false
  try {
    for (const [index, ligne] of verrouille.lignes.entries()) {
      await appelApi(req, 'POST', '/mouvementsStock', {
        ingredientId: String(ligne.ingredientId),
        type: 'entree',
        quantite: ligne.quantite,
        motif: `Approvisionnement ${verrouille._id} - ligne ${index + 1}`
      })
      mouvementsCrees.push(ligne)
    }
  } catch (erreur) {
    for (const ligne of mouvementsCrees.reverse()) {
      try {
        await appelApi(req, 'POST', '/mouvementsStock', {
          ingredientId: String(ligne.ingredientId),
          type: 'sortie',
          quantite: ligne.quantite,
          motif: `Annulation reception ${verrouille._id}`
        })
      } catch {
        echecRetourArriere = true
      }
    }
    await Approvisionnement.updateOne(
      { _id: verrouille._id, statut: 'a_verifier' },
      { statut: echecRetourArriere ? 'a_verifier' : 'commande' }
    )
    throw erreur
  }

  const recue = await Approvisionnement.findOneAndUpdate(
    { _id: verrouille._id, statut: 'a_verifier' },
    { statut: 'recue', dateReception: dateGomaAujourdhui() },
    { returnDocument: 'after' }
  )
  if (!recue) throw new ErreurApi(409, 'La reception vient d etre modifiee')
  res.json(recue)
})

routeur.get('/approvisionnements/:id', exigerConnexion, async (req, res) => {
  res.json(await trouver(Approvisionnement, req.params.id, 'Approvisionnement'))
})

routeur.post('/approvisionnements', ecriture, async (req, res) => {
  const corps = champsAutorises(req.body, [
    'fournisseurId', 'dateCommande', 'dateLivraisonPrevue', 'lignes'
  ])
  const fournisseurId = verifierId(corps.fournisseurId, 'fournisseurId')
  if (!await fournisseurExiste(fournisseurId)) {
    throw new ErreurApi(400, 'Fournisseur inconnu', { fournisseurId: corps.fournisseurId })
  }
  const lignes = await validerLignes(fournisseurId, corps.lignes)
  const approvisionnement = await Approvisionnement.create({
    fournisseurId,
    dateCommande: verifierDateCalendrier(
      corps.dateCommande ?? new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString().slice(0, 10),
      'dateCommande'
    ),
    dateLivraisonPrevue: corps.dateLivraisonPrevue === undefined
      ? null
      : verifierDateCalendrier(corps.dateLivraisonPrevue, 'dateLivraisonPrevue'),
    dateReception: null,
    statut: 'commande',
    lignes
  })
  res.status(201).json(approvisionnement)
})

routeur.put('/approvisionnements/:id', ecriture, async (req, res) => {
  const corps = champsAutorises(req.body, [
    'fournisseurId', 'dateCommande', 'dateLivraisonPrevue', 'lignes'
  ])
  const approvisionnement = await trouver(Approvisionnement, req.params.id, 'Approvisionnement')
  if (approvisionnement.statut !== 'commande') {
    throw new ErreurApi(409, 'Seul un approvisionnement commande peut etre modifie')
  }
  if (corps.fournisseurId !== undefined) {
    corps.fournisseurId = verifierId(corps.fournisseurId, 'fournisseurId')
    if (!await fournisseurExiste(corps.fournisseurId)) {
      throw new ErreurApi(400, 'Fournisseur inconnu', { fournisseurId: corps.fournisseurId })
    }
  }
  if (corps.lignes !== undefined) {
    corps.lignes = await validerLignes(corps.fournisseurId ?? approvisionnement.fournisseurId, corps.lignes)
  } else if (corps.fournisseurId !== undefined &&
    String(corps.fournisseurId) !== String(approvisionnement.fournisseurId)) {
    const lignesExistantes = approvisionnement.lignes.map((ligne) => ({
      ingredientId: String(ligne.ingredientId),
      quantite: ligne.quantite,
      prixUnitaire: ligne.prixUnitaire
    }))
    await validerLignes(corps.fournisseurId, lignesExistantes)
  }
  if (corps.dateCommande !== undefined) corps.dateCommande = verifierDateCalendrier(corps.dateCommande, 'dateCommande')
  if (corps.dateLivraisonPrevue !== undefined) {
    corps.dateLivraisonPrevue = verifierDateCalendrier(corps.dateLivraisonPrevue, 'dateLivraisonPrevue')
  }
  approvisionnement.set(corps)
  res.json(await approvisionnement.save())
})

routeur.patch('/approvisionnements/:id', ecriture, async (req, res) => {
  const corps = champsAutorises(req.body, [
    'fournisseurId', 'dateCommande', 'dateLivraisonPrevue', 'lignes'
  ])
  const approvisionnement = await trouver(Approvisionnement, req.params.id, 'Approvisionnement')
  if (approvisionnement.statut !== 'commande') {
    throw new ErreurApi(409, 'Seul un approvisionnement commande peut etre modifie')
  }
  if (corps.fournisseurId !== undefined) {
    corps.fournisseurId = verifierId(corps.fournisseurId, 'fournisseurId')
    if (!await fournisseurExiste(corps.fournisseurId)) {
      throw new ErreurApi(400, 'Fournisseur inconnu', { fournisseurId: corps.fournisseurId })
    }
  }
  if (corps.lignes !== undefined) {
    corps.lignes = await validerLignes(corps.fournisseurId ?? approvisionnement.fournisseurId, corps.lignes)
  } else if (corps.fournisseurId !== undefined &&
    String(corps.fournisseurId) !== String(approvisionnement.fournisseurId)) {
    const lignesExistantes = approvisionnement.lignes.map((ligne) => ({
      ingredientId: String(ligne.ingredientId),
      quantite: ligne.quantite,
      prixUnitaire: ligne.prixUnitaire
    }))
    await validerLignes(corps.fournisseurId, lignesExistantes)
  }
  if (corps.dateCommande !== undefined) corps.dateCommande = verifierDateCalendrier(corps.dateCommande, 'dateCommande')
  if (corps.dateLivraisonPrevue !== undefined) {
    corps.dateLivraisonPrevue = verifierDateCalendrier(corps.dateLivraisonPrevue, 'dateLivraisonPrevue')
  }
  approvisionnement.set(corps)
  res.json(await approvisionnement.save())
})

routeur.delete('/approvisionnements/:id', ecriture, async (req, res) => {
  const approvisionnement = await trouver(Approvisionnement, req.params.id, 'Approvisionnement')
  if (approvisionnement.statut !== 'commande') {
    throw new ErreurApi(409, 'Seul un approvisionnement commande peut etre supprime')
  }
  await approvisionnement.deleteOne()
  res.status(204).end()
})

export default routeur
