import mongoose from 'mongoose'

export const STATUTS_AVIS = ['visible', 'masque']

const {ObjectId} = mongoose.Schema.Types
const entier = { validator :Number.isInteger, message: 'un nombre entier est attendu' }

const avis = new mongoose.Schema({
    platId: { type: ObjectId, required: true, index: true },
    commandeId: { type: ObjectId },
    nomClient: { type: String, required: true, trim: true, minlength: 2, maxlength: 60 },
    note: { type: Number, required: true, min: 1, max: 5, validate: entier },
    commentaire: { type: String, default: '', trim: true, maxlength: 500 },
    statut: { type: String, enum: STATUTS_AVIS, default: 'visible', index: true },
    creeLe: { type: Date, default: Date.now }
})

// Un seul avis par plat sur une même commande. Sans commande, un client peut noter librement.
avis.index(
    { commandeId: 1, platId: 1 },
    { unique: true, partialFilterExpression: { commandeId: { $type: 'objectId' } } }
)

export const Avis = mongoose.model('Avis', avis, 'avis')
