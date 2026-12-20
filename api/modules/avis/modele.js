import mongoose from 'mongoose'

export const STATUTS_AVIS = ['visible', 'masque']

const { ObjectId } = mongoose.Schema.Types
const entier = { validator: Number.isInteger, message: 'un nombre entier est attendu' }

const avis = new mongoose.Schema({
  platId: { type: ObjectId, required: [true, 'Le plat est obligatoire'], index: true },
  commandeId: { type: ObjectId },
  nomClient: {
    type: String,
    required: [true, 'Le nom du client est obligatoire'],
    trim: true,
    minlength: [2, 'Le nom doit contenir au moins 2 caractères'],
    maxlength: [60, 'Le nom ne doit pas dépasser 60 caractères']
  },
  note: {
    type: Number,
    required: [true, 'La note est obligatoire'],
    min: [1, 'La note doit être comprise entre 1 et 5'],
    max: [5, 'La note doit être comprise entre 1 et 5'],
    validate: entier
  },
  commentaire: {
    type: String,
    default: '',
    trim: true,
    maxlength: [500, 'Le commentaire ne doit pas dépasser 500 caractères']
  },
  statut: {
    type: String,
    enum: { values: STATUTS_AVIS, message: 'Le statut doit être visible ou masque' },
    default: 'visible',
    index: true
  },
  creeLe: { type: Date, default: Date.now }
})

// Un seul avis par plat sur une même commande. Sans commande, un client peut noter librement.
avis.index(
  { commandeId: 1, platId: 1 },
  { unique: true, partialFilterExpression: { commandeId: { $type: 'objectId' } } }
)

export const Avis = mongoose.model('Avis', avis, 'avis')
