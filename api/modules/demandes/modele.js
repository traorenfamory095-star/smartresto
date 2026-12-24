import mongoose from 'mongoose'

export const STATUTS_DEMANDE = ['en_attente', 'traitee', 'refusee']
export const QUANTITE_MAX = 20
export const LIGNES_MAX = 30

const { ObjectId } = mongoose.Schema.Types
const entier = { validator: Number.isInteger, message: 'un nombre entier est attendu' }
const chiffres = (telephone) => String(telephone).replace(/\D/g, '').length

// Les lignes restent dans la demande : elles n'existent pas sans elle.
const ligne = new mongoose.Schema({
  platId: { type: ObjectId, required: true },
  quantite: { type: Number, required: [true, 'la quantité est obligatoire'],
    min: [1, '1 au minimum'], max: [QUANTITE_MAX, `${QUANTITE_MAX} au maximum`], validate: entier },
  prixUnitaire: { type: Number, required: true, min: 0 },
  remarque: { type: String, default: '', trim: true, maxlength: [200, '200 caractères maximum'] }
}, { _id: false })

const demande = new mongoose.Schema({
  nomClient: { type: String, trim: true, required: [true, 'le nom est obligatoire'],
    minlength: [2, '2 caractères minimum'], maxlength: [80, '80 caractères maximum'] },
  telephone: { type: String, trim: true, required: [true, 'le téléphone est obligatoire'],
    maxlength: [30, '30 caractères maximum'],
    validate: { validator: (t) => chiffres(t) >= 8 && chiffres(t) <= 15, message: 'numéro de téléphone invalide' } },
  nbCouverts: { type: Number, required: [true, 'le nombre de personnes est obligatoire'],
    min: [1, '1 au minimum'], max: [20, '20 au maximum'], validate: entier },
  note: { type: String, default: '', trim: true, maxlength: [200, '200 caractères maximum'] },
  creeLe: { type: Date, default: Date.now },
  statut: { type: String, enum: STATUTS_DEMANDE, default: 'en_attente' },
  commandeId: { type: ObjectId },
  lignes: [ligne]
})

// La page des commandes demande toujours « en attente, les plus anciennes d'abord ».
demande.index({ statut: 1, creeLe: 1 })

export const Demande = mongoose.model('Demande', demande, 'demandes')
