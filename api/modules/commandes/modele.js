import mongoose from 'mongoose'

export const STATUTS = ['en_attente', 'en_preparation', 'prete', 'servie', 'payee', 'annulee']
export const STATUTS_CUISINE = ['en_attente', 'en_preparation', 'prete']

const { ObjectId } = mongoose.Schema.Types
const entier = { validator: Number.isInteger, message: 'un nombre entier est attendu' }

const commande = new mongoose.Schema({
  tableId: { type: ObjectId, required: true, index: true },
  serveurId: { type: ObjectId, required: true },
  statut: { type: String, enum: STATUTS, default: 'en_attente', index: true },
  creeLe: { type: Date, default: Date.now },
  nbCouverts: { type: Number, required: true, min: 1, validate: entier },
  note: { type: String, default: '', trim: true, maxlength: 500 }
})

const ligne = new mongoose.Schema({
  commandeId: { type: ObjectId, required: true, index: true },
  platId: { type: ObjectId, required: true },
  quantite: { type: Number, required: true, min: 1, validate: entier },
  prixUnitaire: { type: Number, required: true, min: 0 },
  statutCuisine: { type: String, enum: STATUTS_CUISINE, default: 'en_attente' },
  remarque: { type: String, default: '', trim: true, maxlength: 200 }
})

export const Commande = mongoose.model('Commande', commande, 'commandes')
export const LigneCommande = mongoose.model('LigneCommande', ligne, 'lignesCommande')
