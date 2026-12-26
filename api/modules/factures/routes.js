import { Router } from 'express'
import { verifierId } from '../../socle/ids.js'
import { champsAutorises } from '../../socle/corps.js'
import { lister } from '../../socle/filtres.js'
import { exigerRole } from '../../socle/droits.js'
import { Facture, Paiement } from './modele.js'
import { creerFacture } from './service.js'
import { reponseFacture, reponsePaiement } from './reponses.js'
import {
  obtenirFacture, syntheseFacture, enregistrerPaiement,
  cloturerFacture, erreurApresEcriture
} from './paiements.js'

const routeur = Router()
const caisse = exigerRole('caissier', 'gerant', 'admin')

routeur.get('/factures', caisse, async (req, res) => {
  const factures = await lister(Facture, req, res, {
    filtres: ['commandeId', 'statut', 'numero'],
    tris: ['numero', 'creeLe', 'total', 'statut'],
    recherche: ['numero']
  })
  res.json(factures.map(reponseFacture))
})

async function detailFacture(facture) {
  return { ...reponseFacture(facture), ...await syntheseFacture(facture) }
}

routeur.get('/factures/:id', caisse, async (req, res) => {
  res.json(await detailFacture(await obtenirFacture(verifierId(req.params.id))))
})

routeur.post('/factures', caisse, async (req, res) => {
  let facture = await creerFacture(req.body)
  if (facture.total === 0) {
    try {
      facture = await cloturerFacture(req, facture._id)
    } catch (erreur) {
      throw erreurApresEcriture(erreur, {
        factureCreee: true, factureId: String(facture._id), repriseNecessaire: true
      })
    }
  }
  res.status(201).json(await detailFacture(facture))
})

routeur.patch('/factures/:id/cloturer', caisse, async (req, res) => {
  champsAutorises(req.body ?? {}, [])
  res.json(await detailFacture(await cloturerFacture(req, verifierId(req.params.id))))
})

routeur.get('/paiements', caisse, async (req, res) => {
  const paiements = await lister(Paiement, req, res, {
    filtres: ['factureId', 'mode'], tris: ['date', 'montant']
  })
  res.json(paiements.map(reponsePaiement))
})

routeur.post('/paiements', caisse, async (req, res) => {
  const { paiement, repetition } = await enregistrerPaiement(req)
  res.status(repetition ? 200 : 201).json(reponsePaiement(paiement))
})

export default routeur
