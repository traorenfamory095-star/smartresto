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

  res.json(await collection('paiements').aggregate([
    { $match: { date: { $gte: debut, $lt: fin } } },
    {
      $group: {
        _id: { $dateToString: { format: '%Y-%m-%d', date: '$date', timezone: FUSEAU } },
        total: { $sum: '$montant' },
        paiements: { $sum: 1 }
      }
    },
    { $sort: { _id: 1 } },
    {
      $project: {
        _id: 0,
        jour: '$_id',
        total: { $round: ['$total', 2] },
        paiements: 1
      }
    }
  ]).toArray())
})

// 2. Plats les plus vendus (commandes payées uniquement)
routeur.get('/rapports/plats-populaires', direction, async (req, res) => {
  const limite = req.query.limite === undefined ? 5 : Number(req.query.limite)
  if (!Number.isInteger(limite) || limite < 1 || limite > 50) {
    throw new ErreurApi(400, 'Paramètres invalides', { limite: 'un entier entre 1 et 50' })
  }

  res.json(await collection('lignesCommande').aggregate([
    { $lookup: { from: 'commandes', localField: 'commandeId', foreignField: '_id', as: 'commande' } },
    { $match: { 'commande.statut': 'payee' } },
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

// 3. Résumé d'une journée
routeur.get('/rapports/resume', direction, async (req, res) => {
  const jour = req.query.jour === undefined ? aujourdhuiGoma() : verifierJour(req.query.jour, 'jour')
  const { debut, fin } = intervalle(jour, jour)

  const [[ventes], nombreCommandes] = await Promise.all([
    collection('paiements').aggregate([
      { $match: { date: { $gte: debut, $lt: fin } } },
      { $group: { _id: null, total: { $sum: '$montant' } } }
    ]).toArray(),
    collection('commandes').countDocuments({ creeLe: { $gte: debut, $lt: fin }, statut: { $ne: 'annulee' } })
  ])

  const chiffreAffaires = Math.round((ventes?.total ?? 0) * 100) / 100
  res.json({
    jour,
    chiffreAffaires,
    nombreCommandes,
    panierMoyen: nombreCommandes ? Math.round((chiffreAffaires / nombreCommandes) * 100) / 100 : 0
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