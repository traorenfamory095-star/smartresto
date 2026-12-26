// Usage exclusif après arrêt de tous les processus API : aucun encaissement en parallèle.
import mongoose from 'mongoose'
import { config } from '../../config.js'
import { verifierId } from '../../socle/ids.js'
import { reconcilierOperationHorsLigne } from './paiements.js'

const [id, confirmation] = process.argv.slice(2)
if (!id || confirmation !== '--api-arretee') {
  console.error('Usage : node api/modules/factures/reconcilier.js <factureId> --api-arretee')
  console.error('Arrêtez toutes les instances API avant toute réconciliation.')
  process.exitCode = 1
} else {
  try {
    await mongoose.connect(config.mongoUri, { serverSelectionTimeoutMS: 5000 })
    console.log(await reconcilierOperationHorsLigne(verifierId(id)))
  } catch (erreur) {
    console.error('Réconciliation interrompue :', erreur.message)
    process.exitCode = 1
  } finally {
    await mongoose.disconnect()
  }
}
