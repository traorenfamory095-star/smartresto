// VERSION PROVISOIRE : laisse tout passer. Gaël remplacera ce fichier (via une PR)
// en gardant les mêmes noms : exigerConnexion et exigerRole(...roles).
// Après ces middlewares, req.utilisateur vaut { id, role }.
import { idDeDepart } from './ids.js'

export function exigerConnexion(req, res, next) {
  req.utilisateur = { id: String(idDeDepart('employes', 1)), role: 'admin' }
  next()
}

export function exigerRole(...roles) {
  // La vraie version répondra 401 sans jeton et 403 si le rôle n'est pas dans la liste.
  return exigerConnexion
}
