import { Router } from 'express'
import mongoose from 'mongoose'
import { ErreurApi } from '../../socle/erreurs.js'
import { exigerRole } from '../../socle/droits.js'
import { FUSEAU, intervalle, verifierJour, aujourdhuiGoma } from './periodes.js'

const routeur = Router()
const direction = exigerRole('gerant', 'admin')
const collection = (nom) => mongoose.connection.collection(nom) // lecture seule

// 1. Chiffre d'affaires par jour
routeur.get('/rapports/ventes', direction, async (req, res) => {
  const { debut, fin } = intervalle(req.query.du, req.query.au)

  const [paiementsParJour, commandesParJour] = await Promise.all([
    collection('paiements').aggregate([
      { $match: { date: { $gte: debut, $lt: fin } } },
      {
        $group: {
          _id: { $dateToString: { format: '%Y-%m-%d', date: '$date', timezone: FUSEAU } },
          total: { $sum: '$montant' },
          paiements: { $sum: 1 }
        }
      },
      { $sort: { _id: 1 } }
    ]).toArray(),
    collection('commandes').aggregate([
      { $match: { creeLe: { $gte: debut, $lt: fin }, statut: { $ne: 'annulee' } } },
      {
        $group: {
          _id: { $dateToString: { format: '%Y-%m-%d', date: '$creeLe', timezone: FUSEAU } },
          nombreCommandes: { $sum: 1 },
          nombreCouverts: { $sum: { $ifNull: ['$nbCouverts', 0] } }
        }
      }
    ]).toArray()
  ])

  const commandesMap = new Map(commandesParJour.map((c) => [c._id, c]))

  res.json(
    paiementsParJour.map((p) => {
      const cmd = commandesMap.get(p._id)
      return {
        jour: p._id,
        total: Math.round(p.total * 100) / 100,
        paiements: p.paiements,
        nombreCommandes: cmd?.nombreCommandes ?? 0,
        nombreCouverts: cmd?.nombreCouverts ?? 0
      }
    })
  )
})

// 2. Plats les plus vendus (commandes payées uniquement, filtrées par du/au)
routeur.get('/rapports/plats-populaires', direction, async (req, res) => {
  const limite = req.query.limite === undefined ? 5 : Number(req.query.limite)
  if (!Number.isInteger(limite) || limite < 1 || limite > 50) {
    throw new ErreurApi(400, 'Paramètres invalides', { limite: 'un entier entre 1 et 50' })
  }

  const { debut, fin } = intervalle(req.query.du, req.query.au)

  res.json(await collection('lignesCommande').aggregate([
    { $lookup: { from: 'commandes', localField: 'commandeId', foreignField: '_id', as: 'commande' } },
    {
      $match: {
        'commande.statut': 'payee',
        'commande.creeLe': { $gte: debut, $lt: fin }
      }
    },
    {
      $group: {
        _id: '$platId',
        quantite: { $sum: '$quantite' },
        chiffreAffaires: { $sum: { $multiply: ['$quantite', '$prixUnitaire'] } }
      }
    },
    { $sort: { quantite: -1, chiffreAffaires: -1 } },
    { $limit: limite },
    { $lookup: { from: 'plats', localField: '_id', foreignField: '_id', as: 'plat' } },
    {
      $project: {
        _id: 0,
        platId: '$_id',
        nom: { $first: '$plat.nom' },
        quantite: 1,
        chiffreAffaires: { $round: ['$chiffreAffaires', 2] }
      }
    }
  ]).toArray())
})

// 3. Résumé d'une journée ou d'une période (?jour=... ou ?du=...&au=...)
routeur.get('/rapports/resume', direction, async (req, res) => {
  let debut
  let fin
  let libelleJour = null

  if (req.query.du && req.query.au) {
    const bornes = intervalle(req.query.du, req.query.au)
    debut = bornes.debut
    fin = bornes.fin
    libelleJour = req.query.au
  } else {
    const jour = req.query.jour === undefined ? aujourdhuiGoma() : verifierJour(req.query.jour, 'jour')
    const bornes = intervalle(jour, jour)
    debut = bornes.debut
    fin = bornes.fin
    libelleJour = jour
  }

  const [[ventes], [statsCmd], ventesParCategorie, topServeurs] = await Promise.all([
    collection('paiements').aggregate([
      { $match: { date: { $gte: debut, $lt: fin } } },
      { $group: { _id: null, total: { $sum: '$montant' } } }
    ]).toArray(),

    collection('commandes').aggregate([
      { $match: { creeLe: { $gte: debut, $lt: fin }, statut: { $ne: 'annulee' } } },
      {
        $group: {
          _id: null,
          nombreCommandes: { $sum: 1 },
          nombreCouverts: { $sum: { $ifNull: ['$nbCouverts', 0] } }
        }
      }
    ]).toArray(),

    // Ventes par catégorie (avec jointure plats -> categories)
    collection('lignesCommande').aggregate([
      { $lookup: { from: 'commandes', localField: 'commandeId', foreignField: '_id', as: 'commande' } },
      {
        $match: {
          'commande.statut': 'payee',
          'commande.creeLe': { $gte: debut, $lt: fin }
        }
      },
      { $lookup: { from: 'plats', localField: 'platId', foreignField: '_id', as: 'plat' } },
      {
        $lookup: {
          from: 'categories',
          localField: 'plat.categorieId',
          foreignField: '_id',
          as: 'categorie'
        }
      },
      {
        $group: {
          _id: {
            $ifNull: [
              { $first: '$categorie.nom' },
              { $ifNull: [{ $first: '$plat.categorie' }, 'Autre'] }
            ]
          },
          quantite: { $sum: '$quantite' },
          total: { $sum: { $multiply: ['$quantite', '$prixUnitaire'] } }
        }
      },
      { $sort: { total: -1 } },
      {
        $project: {
          _id: 0,
          categorie: '$_id',
          nom: '$_id',
          quantite: 1,
          total: { $round: ['$total', 2] }
        }
      }
    ]).toArray(),

    // Top serveurs (avec calcul du total depuis lignesCommande + alias pour le front)
    collection('commandes').aggregate([
      { $match: { creeLe: { $gte: debut, $lt: fin }, statut: { $ne: 'annulee' } } },
      { $lookup: { from: 'lignesCommande', localField: '_id', foreignField: 'commandeId', as: 'lignes' } },
      { $lookup: { from: 'employes', localField: 'serveurId', foreignField: '_id', as: 'serveur' } },
      {
        $addFields: {
          totalCommande: {
            $sum: {
              $map: {
                input: '$lignes',
                as: 'ligne',
                in: { $multiply: ['$$ligne.quantite', '$$ligne.prixUnitaire'] }
              }
            }
          }
        }
      },
      {
        $group: {
          _id: '$serveurId',
          nom: { $first: { $ifNull: [{ $first: '$serveur.nom' }, 'Inconnu'] } },
          commandes: { $sum: 1 },
          total: { $sum: '$totalCommande' }
        }
      },
      { $sort: { total: -1, commandes: -1 } },
      {
        $project: {
          _id: 0,
          nom: 1,
          commandes: 1,
          nombreCommandes: '$commandes',
          total: { $round: ['$total', 2] },
          chiffreAffaires: { $round: ['$total', 2] },
          montant: { $round: ['$total', 2] }
        }
      }
    ]).toArray()
  ])

  const chiffreAffaires = Math.round((ventes?.total ?? 0) * 100) / 100
  const nombreCommandes = statsCmd?.nombreCommandes ?? 0
  const nombreCouverts = statsCmd?.nombreCouverts ?? 0

  res.json({
    jour: libelleJour,
    chiffreAffaires,
    nombreCommandes,
    nombreCouverts,
    panierMoyen: nombreCommandes ? Math.round((chiffreAffaires / nombreCommandes) * 100) / 100 : 0,
    ventesParCategorie,
    topServeurs
  })
})

// 4. Bonus : répartition par mode de paiement
routeur.get('/rapports/modes-paiement', direction, async (req, res) => {
  const { debut, fin } = intervalle(req.query.du, req.query.au)

  res.json(await collection('paiements').aggregate([
    { $match: { date: { $gte: debut, $lt: fin } } },
    {
      $group: {
        _id: '$mode',
        total: { $sum: '$montant' },
        paiements: { $sum: 1 }
      }
    },
    { $sort: { total: -1 } },
    {
      $project: {
        _id: 0,
        mode: '$_id',
        total: { $round: ['$total', 2] },
        paiements: 1
      }
    }
  ]).toArray())
})

export default routeur