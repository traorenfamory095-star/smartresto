import mongoose from 'mongoose'

export const ZONES = ['terrasse', 'salle', 'vip']
export const STATUTS_RESERVATION = ['confirmee', 'annulee', 'terminee']

const { ObjectId } = mongoose.Schema.Types
const entier = { validator: Number.isInteger, message: 'un nombre entier est attendu' }

const table = new mongoose.Schema({
  numero: { type: Number, required: [true, 'le numéro est obligatoire'], min: [1, 'le numéro commence à 1'], validate: entier, unique: true },
  capacite: { type: Number, required: [true, 'la capacité est obligatoire'], min: [1, '1 place minimum'], max: [20, '20 places maximum'], validate: entier },
  zone: { type: String, required: [true, 'la zone est obligatoire'], enum: { values: ZONES, message: 'terrasse, salle ou vip' } },
  actif: { type: Boolean, default: true }
})

const reservation = new mongoose.Schema({
  tableId: { type: ObjectId, required: [true, 'la table est obligatoire'] },
  nomClient: { type: String, trim: true, required: [true, 'le nom est obligatoire'], minlength: [2, '2 caractères minimum'], maxlength: [80, '80 caractères maximum'] },
  telephone: { type: String, trim: true, required: [true, 'le téléphone est obligatoire'], match: [/^\+?[0-9 ]{8,20}$/, 'numéro de téléphone invalide'] },
  nbPersonnes: { type: Number, required: [true, 'le nombre de personnes est obligatoire'], min: [1, '1 personne minimum'], validate: entier },
  date: { type: String, required: [true, 'la date est obligatoire'], match: [/^\d{4}-\d{2}-\d{2}$/, 'format AAAA-MM-JJ attendu'] },
  heure: { type: String, required: [true, 'l\'heure est obligatoire'], match: [/^([01]\d|2[0-3]):[0-5]\d$/, 'format HH:MM attendu'] },
  statut: { type: String, enum: { values: STATUTS_RESERVATION, message: 'confirmee, annulee ou terminee' }, default: 'confirmee' },
  note: { type: String, default: '', trim: true, maxlength: [300, '300 caractères maximum'] }
})

// Index composé : la recherche de conflit filtre toujours sur ces trois champs ensemble.
reservation.index({ tableId: 1, date: 1, statut: 1 })

export const Table = mongoose.model('Table', table, 'tables')
export const Reservation = mongoose.model('Reservation', reservation, 'reservations')
