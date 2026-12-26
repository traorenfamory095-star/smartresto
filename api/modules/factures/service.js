import mongoose from 'mongoose'
import { ErreurApi } from '../../socle/erreurs.js'
import { verifierId } from '../../socle/ids.js'
import { champsAutorises } from '../../socle/corps.js'
import { Facture } from './modele.js'
import { calculerMontants, verifierRemise } from './regles.js'
import { allouerNumeroFacture } from './compteur.js'

let preparationIndex

// Ne pas accepter d'écritures financières avant la création effective
// des index uniques. Une erreur d'initialisation ne reste pas en cache.
export function garantirIndexFactures() {
  if (!preparationIndex) {
    preparationIndex = (async () => {
      try {
        await Facture.createIndexes()
      } catch (erreur) {
        if (erreur.code === 11000) {
          throw new ErreurApi(409, 'Doublons existants : impossible de créer les index uniques des factures')
        }
        throw erreur
      }

      const indexes = await Facture.collection.listIndexes().toArray()
      const indexUnique = champ => indexes.some(index =>
        index.unique === true &&
        Object.keys(index.key).length === 1 &&
        index.key[champ] === 1 &&
        !index.sparse && !index.partialFilterExpression
      )
      if (!indexUnique('numero') || !indexUnique('commandeId')) {
        throw new Error('Index uniques des factures indisponibles')
      }
    })().catch(erreur => {
      preparationIndex = undefined
      throw erreur
    })
  }

  return preparationIndex
}

export async function creerFacture(corps) {
  const donnees = champsAutorises(corps, ['commandeId', 'remisePourcentage'])
  const commandeId = verifierId(donnees.commandeId, 'commandeId')
  const remisePourcentage = donnees.remisePourcentage === undefined
    ? 0 : donnees.remisePourcentage

  try {
    verifierRemise(remisePourcentage)
  } catch (erreur) {
    if (!(erreur instanceof RangeError)) throw erreur
    throw new ErreurApi(400, 'Données invalides', { remisePourcentage: erreur.message })
  }

  // Les collections des collègues sont utilisées exclusivement en lecture.
  const commandes = mongoose.connection.collection('commandes')
  const commande = await commandes.findOne({ _id: commandeId })
  if (!commande) throw new ErreurApi(404, 'Commande introuvable')

  if (commande.statut !== 'servie') {
    throw new ErreurApi(409, 'Seule une commande servie peut être facturée')
  }

  await garantirIndexFactures()
  if (await Facture.exists({ commandeId })) {
    throw new ErreurApi(409, 'Cette commande possède déjà une facture')
  }

  const lignes = await mongoose.connection.collection('lignesCommande')
    .find({ commandeId }).toArray()

  let montants
  try {
    montants = calculerMontants(lignes, remisePourcentage)
  } catch (erreur) {
    if (!(erreur instanceof RangeError)) throw erreur
    throw new ErreurApi(409, 'Impossible de facturer les lignes de cette commande', { lignes: erreur.message })
  }

  // Le numéro et la date correspondent au même instant serveur.
  const creeLe = new Date()
  const numero = await allouerNumeroFacture(creeLe)

  // Nouvelle lecture pour détecter un changement d'état intervenu pendant le calcul.
  // Cela réduit la fenêtre de concurrence sans prétendre verrouiller le module Commandes.
  if (!await commandes.findOne({ _id: commandeId, statut: 'servie' })) {
    throw new ErreurApi(409, 'La commande a changé d’état pendant la facturation')
  }

  try {
    return await Facture.create({
      commandeId,
      numero,
      ...montants,
      statut: 'emise',
      clotureEnAttente: montants.total === 0,
      creeLe
    })
  } catch (erreur) {
    // Même si deux requêtes ont franchi le contrôle exists(), l'index unique tranche.
    if (erreur.code === 11000 && erreur.keyPattern?.commandeId) {
      throw new ErreurApi(409, 'Cette commande possède déjà une facture')
    }
    throw erreur
  }
}
