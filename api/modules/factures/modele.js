import mongoose from 'mongoose'

export const STATUTS_FACTURE = ['emise', 'payee', 'annulee']

const { ObjectId } = mongoose.Schema.Types

const montant = () => ({
  type: Number,
  required: true,
  min: 0,
  validate: {
    validator: Number.isFinite,
    message: 'un montant fini est attendu'
  }
})

export const MODES_PAIEMENT = ['especes', 'mobile_money', 'carte']

const intention = new mongoose.Schema({
  paiementId: { type: ObjectId, required: true },
  cleIdempotence: { type: String, required: true },
  montant: { type: Number, required: true },
  mode: { type: String, enum: MODES_PAIEMENT, required: true },
  date: { type: Date, required: true }
}, { _id: false })

const facture = new mongoose.Schema({
  commandeId: { type: ObjectId, required: true },
  numero: { type: String, required: true, match: /^F-\d{4}-\d{4,}$/ },
  sousTotal: montant(),
  remise: montant(),
  taxe: montant(),
  total: montant(),
  statut: { type: String, enum: STATUTS_FACTURE, default: 'emise', index: true },
  creeLe: { type: Date, required: true, default: Date.now },
  operationPaiement: { type: intention, default: undefined },
  clotureEnAttente: { type: Boolean, default: false }
})

// La base protège l'unicité, même si deux requêtes arrivent ensemble.
facture.index({ numero: 1 }, { unique: true })
facture.index({ commandeId: 1 }, { unique: true })

const compteur = new mongoose.Schema({
  _id: { type: String, required: true, match: /^factures:\d{4}$/ },
  sequence: {
    type: Number,
    required: true,
    min: 0,
    validate: {
      validator: Number.isSafeInteger,
      message: 'une séquence entière sûre est attendue'
    }
  }
}, { versionKey: false })

export const Facture = mongoose.model('Facture', facture, 'factures')
export const CompteurFacture = mongoose.model('CompteurFacture', compteur, 'compteursFactures')

const paiement = new mongoose.Schema({
  factureId: { type: ObjectId, required: true, index: true },
  montant: { type: Number, required: true, min: 0.01, validate: Number.isFinite },
  mode: { type: String, enum: MODES_PAIEMENT, required: true },
  date: { type: Date, required: true, default: Date.now },
  cleIdempotence: { type: String }
})

// Les paiements de départ ne possèdent pas de clé d'idempotence.
paiement.index({ factureId: 1, cleIdempotence: 1 }, {
  unique: true, partialFilterExpression: { cleIdempotence: { $type: 'string' } }
})

export const Paiement = mongoose.model('Paiement', paiement, 'paiements')
