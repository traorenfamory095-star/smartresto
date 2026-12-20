import mongoose from 'mongoose'

export const ROLES = ['admin', 'gerant', 'serveur', 'cuisinier', 'caissier']

const employe = new mongoose.Schema({
  nom: { type: String, trim: true, required: [true, 'le nom est obligatoire'],
    minlength: [2, '2 caractères minimum'], maxlength: [80, '80 caractères maximum'] },
  email: {
    type: String, trim: true, lowercase: true, unique: true,
    required: [true, 'l\'e-mail est obligatoire'],
    match: [/^[^\s@]+@[^\s@]+\.[^\s@]+$/, 'adresse e-mail invalide']
  },
  motDePasse: { type: String, required: true, select: false },
  role: { type: String, required: [true, 'le rôle est obligatoire'],
    enum: { values: ROLES, message: 'rôle inconnu' } },
  actif: { type: Boolean, default: true },
  creeLe: { type: String, default: () => new Date(Date.now() + 2 * 3600 * 1000).toISOString().slice(0, 10) }
})

export const Employe = mongoose.model('Employe', employe, 'employes')