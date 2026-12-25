// Vérification des droits. Propriétaire : Gaël. Remplace la version provisoire du socle,
// avec les mêmes noms : exigerConnexion et exigerRole(...roles).
import jwt from 'jsonwebtoken'
import mongoose from 'mongoose'
import { config } from '../config.js'
import { ErreurApi } from './erreurs.js'

// Fonction pure, testée : l'administrateur a tous les droits.
export function roleAutorise(role, roles) {
  return role === 'admin' || roles.includes(role)
}

export async function exigerConnexion(req, res, next) {
  const [type, jeton] = String(req.headers.authorization ?? '').split(' ')
  if (type !== 'Bearer' || !jeton) throw new ErreurApi(401, 'Connexion requise')

  let charge
  try {
    charge = jwt.verify(jeton, config.secretJwt)
  } catch {
    throw new ErreurApi(401, 'Session expirée ou jeton invalide : reconnectez-vous')
  }

  // On relit l'employé : un compte désactivé perd ses droits tout de suite, sans attendre 8 h.
  const employe = mongoose.isValidObjectId(charge.sub) && await mongoose.connection.collection('employes')
    .findOne({ _id: new mongoose.Types.ObjectId(charge.sub) }, { projection: { role: 1, actif: 1 } })
  if (!employe || employe.actif !== true) throw new ErreurApi(401, 'Compte inconnu ou désactivé')

  req.utilisateur = { id: String(employe._id), role: employe.role }
  next()
}

export function exigerRole(...roles) {
  // Express accepte un tableau de middlewares : connexion d'abord, rôle ensuite.
  return [exigerConnexion, (req, res, next) => {
    if (!roleAutorise(req.utilisateur.role, roles)) {
      throw new ErreurApi(403, 'Votre rôle ne permet pas cette action')
    }
    next()
  }]
}