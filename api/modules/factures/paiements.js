import mongoose from 'mongoose'
import { ErreurApi } from '../../socle/erreurs.js'
import { verifierId } from '../../socle/ids.js'
import { champsAutorises } from '../../socle/corps.js'
import { appelApi } from '../../socle/appelInterne.js'
import { Facture, Paiement, MODES_PAIEMENT } from './modele.js'

let indexationPaiements
async function garantirIndexPaiements() {
  if (!indexationPaiements) {
    indexationPaiements = (async () => {
      await Paiement.createIndexes()
      const indexes = await Paiement.collection.listIndexes().toArray()
      if (!indexes.some(i => i.unique === true && i.key.factureId === 1 &&
        i.key.cleIdempotence === 1 && Object.keys(i.key).length === 2 &&
        i.partialFilterExpression?.cleIdempotence?.$type === 'string')) {
        throw new Error('Index d’idempotence des paiements indisponible')
      }
    })().catch(e => { indexationPaiements = undefined; throw e })
  }
  return indexationPaiements
}

function centimes(montant) {
  const c = Math.round(montant * 100)
  if (typeof montant !== 'number' || !Number.isSafeInteger(c) ||
      montant < 0 || c / 100 !== montant) {
    throw new ErreurApi(400, 'Montant non valide : deux décimales au maximum')
  }
  return c
}

// Somme MongoDB des montants, convertis en centimes entiers.
export async function sommerPaiements(factureId) {
  const [resultat] = await Paiement.aggregate([
    { $match: { factureId } },
    { $group: { _id: null, total: {
      $sum: { $round: [{ $multiply: [{ $toDecimal: '$montant' }, 100] }, 0] }
    } } }
  ])
  const somme = Number(resultat?.total?.toString() ?? '0')
  if (!Number.isSafeInteger(somme) || somme < 0) throw new Error('Somme des paiements invalide')
  return somme
}

export async function syntheseFacture(facture) {
  const montantPaye = await sommerPaiements(facture._id)
  return {
    montantPaye: montantPaye / 100,
    resteAPayer: Math.max(0, centimes(facture.total) - montantPaye) / 100,
    clotureEnAttente: facture.clotureEnAttente === true
  }
}

function verifierCle(entete, corps) {
  if (entete !== undefined && corps !== undefined && entete !== corps) {
    throw new ErreurApi(400, 'Clés d’idempotence différentes')
  }
  const cle = entete ?? corps
  if (typeof cle !== 'string' || !/^[a-zA-Z0-9_.:-]{1,128}$/.test(cle)) {
    throw new ErreurApi(400, 'Une clé d’idempotence valide est obligatoire')
  }
  return cle
}

export async function obtenirFacture(id) {
  const facture = await Facture.findById(id)
  if (!facture) throw new ErreurApi(404, 'Facture introuvable')
  return facture
}

function conflitVerrou() {
  return new ErreurApi(409, 'Une opération de paiement est en cours ; réessayez avec la même clé')
}

async function libererOperation(factureId, paiementId) {
  await Facture.updateOne(
    { _id: factureId, 'operationPaiement.paiementId': paiementId },
    { $unset: { operationPaiement: 1 } }
  )
}

// L'opération ne peut être libérée après écriture qu'une fois le paiement
// retrouvé dans MongoDB. Un exécutant ancien ne peut pas libérer un autre verrou.
async function finaliserOperation(factureId, paiementId) {
  const facture = await obtenirFacture(factureId)
  if (!facture.operationPaiement?.paiementId?.equals(paiementId)) return facture
  if (!await Paiement.exists({ _id: paiementId, factureId })) throw conflitVerrou()
  const paye = await sommerPaiements(factureId)
  if (paye > centimes(facture.total)) throw new ErreurApi(409, 'Montant payé incohérent')
  await Facture.updateOne(
    { _id: factureId, 'operationPaiement.paiementId': paiementId },
    { $unset: { operationPaiement: 1 }, $set: { clotureEnAttente: paye === centimes(facture.total) } }
  )
  return obtenirFacture(factureId)
}

export async function cloturerFacture(req, factureId) {
  let facture = await obtenirFacture(factureId)
  if (facture.statut === 'payee') return facture
  if (facture.statut !== 'emise') throw new ErreurApi(409, 'Facture non clôturable')
  if (facture.operationPaiement) throw conflitVerrou()
  const paye = await sommerPaiements(factureId)
  if (paye !== centimes(facture.total)) throw new ErreurApi(409, 'La facture n’est pas intégralement réglée')

  const marque = await Facture.findOneAndUpdate(
    { _id: factureId, statut: 'emise', operationPaiement: null },
    { $set: { clotureEnAttente: true } }, { returnDocument: 'after' }
  )
  if (!marque) {
    facture = await obtenirFacture(factureId)
    if (facture.statut === 'payee') return facture
    throw conflitVerrou()
  }

  const chemin = '/commandes/' + facture.commandeId
  const commande = await appelApi(req, 'GET', chemin)
  if (commande.statut !== 'payee') {
    try {
      await appelApi(req, 'PATCH', chemin + '/statut', { statut: 'payee' })
    } catch (erreur) {
      // Une autre tentative peut avoir réussi ou la réponse peut avoir été perdue.
      let actuelle
      try { actuelle = await appelApi(req, 'GET', chemin) } catch { /* erreur initiale conservée */ }
      if (actuelle?.statut !== 'payee') throw erreur
    }
  }
  await Facture.updateOne(
    { _id: factureId, statut: 'emise', operationPaiement: null },
    { $set: { statut: 'payee', clotureEnAttente: false } }
  )
  facture = await obtenirFacture(factureId)
  if (facture.statut !== 'payee') throw conflitVerrou()
  return facture
}

export function erreurApresEcriture(erreur, details) {
  if (erreur instanceof ErreurApi) {
    return new ErreurApi(erreur.statut, erreur.message, { ...erreur.details, ...details })
  }
  return new ErreurApi(503, 'Écriture enregistrée ; la clôture doit être reprise', details)
}

async function traiterPaiementEnregistre(req, paiement, repetition) {
  const factureId = paiement.factureId
  try {
    const facture = await finaliserOperation(factureId, paiement._id)
    // Une clôture en attente est reprise sans enregistrer un second paiement.
    if (facture.clotureEnAttente) await cloturerFacture(req, factureId)
  } catch (erreur) {
    throw erreurApresEcriture(erreur, {
      paiementEnregistre: true, paiementId: String(paiement._id), factureId: String(factureId),
      repriseNecessaire: true
    })
  }
  return { paiement, repetition }
}

export async function enregistrerPaiement(req) {
  const corps = champsAutorises(req.body, ['factureId', 'montant', 'mode', 'cleIdempotence'])
  const factureId = verifierId(corps.factureId, 'factureId')
  const montantCentimes = centimes(corps.montant)
  if (montantCentimes <= 0) throw new ErreurApi(400, 'Le montant doit être positif')
  if (!MODES_PAIEMENT.includes(corps.mode)) throw new ErreurApi(400, 'Mode de paiement invalide')
  const cleIdempotence = verifierCle(req.get('Idempotency-Key'), corps.cleIdempotence)

  await garantirIndexPaiements()
  const filtre = { factureId, cleIdempotence }
  const reprendre = async () => {
    const existant = await Paiement.findOne(filtre)
    if (!existant) return null
    if (existant.montant !== corps.montant || existant.mode !== corps.mode) {
      throw new ErreurApi(409, 'Cette clé correspond déjà à un autre paiement')
    }
    return traiterPaiementEnregistre(req, existant, true)
  }

  const repetition = await reprendre()
  if (repetition) return repetition

  const facture = await obtenirFacture(factureId)
  if (facture.statut !== 'emise' || facture.clotureEnAttente) {
    const existant = await reprendre()
    if (existant) return existant
    throw new ErreurApi(409, 'Cette facture ne peut plus recevoir de paiement')
  }

  const operation = {
    paiementId: new mongoose.Types.ObjectId(),
    cleIdempotence, montant: corps.montant, mode: corps.mode, date: new Date()
  }
  const verrou = await Facture.findOneAndUpdate(
    { _id: factureId, statut: 'emise', operationPaiement: null, clotureEnAttente: { $ne: true } },
    { $set: { operationPaiement: operation } },
    { returnDocument: 'after' }
  )
  if (!verrou) {
    const existant = await reprendre()
    if (existant) return existant
    throw conflitVerrou()
  }

  // La même clé peut avoir été enregistrée juste avant l'acquisition.
  const deja = await Paiement.findOne(filtre)
  if (deja) {
    await libererOperation(factureId, operation.paiementId)
    return reprendre()
  }
  const paye = await sommerPaiements(factureId)
  if (montantCentimes > centimes(verrou.total) - paye) {
    await libererOperation(factureId, operation.paiementId)
    throw new ErreurApi(409, 'Le montant dépasse le reste à payer')
  }

  // Si l'écriture échoue de façon incertaine, conserver l'intention.
  // Jamais de déverrouillage sur délai, ni d'effacement d'un paiement confirmé.
  const paiement = await Paiement.create({
    _id: operation.paiementId,
    factureId, montant: operation.montant, mode: operation.mode,
    date: operation.date, cleIdempotence
  })
  return traiterPaiementEnregistre(req, paiement, false)
}

// Usage hors ligne uniquement, après arrêt confirmé de TOUS les processus API.
// Si le paiement est absent, le client peut réessayer avec la même clé.
export async function reconcilierOperationHorsLigne(factureId) {
  const facture = await obtenirFacture(factureId)
  const operation = facture.operationPaiement
  if (!operation) return { resultat: 'aucune_operation' }
  const paiement = await Paiement.findById(operation.paiementId)
  if (!paiement) {
    await libererOperation(factureId, operation.paiementId)
    return { resultat: 'intention_sans_paiement_liberee' }
  }
  if (!paiement.factureId.equals(factureId) ||
      paiement.cleIdempotence !== operation.cleIdempotence ||
      paiement.montant !== operation.montant || paiement.mode !== operation.mode) {
    throw new ErreurApi(409, 'Le paiement retrouvé ne correspond pas à l’intention')
  }
  const finalisee = await finaliserOperation(factureId, operation.paiementId)
  return { resultat: 'paiement_confirme', clotureEnAttente: finalisee.clotureEnAttente }
}
