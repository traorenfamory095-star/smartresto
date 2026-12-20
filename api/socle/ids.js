import { createHash } from 'node:crypto'
import mongoose from 'mongoose'
import { ErreurApi } from './erreurs.js'

// Même identifiant sur toutes les machines, et l'ordre des anciens numéros est conservé.
export function idDeDepart(ressource, ancienId) {
  const bloc = createHash('sha1').update(ressource).digest('hex').slice(0, 8)
  return new mongoose.Types.ObjectId(`65000000${bloc}${ancienId.toString(16).padStart(8, '0')}`)
}

export function verifierId(valeur, champ = 'id') {
  if (typeof valeur !== 'string' || !/^[0-9a-f]{24}$/i.test(valeur)) {
    throw new ErreurApi(400, `Identifiant mal formé : ${champ}`, { [champ]: 'texte de 24 caractères attendu' })
  }
  return new mongoose.Types.ObjectId(valeur)
}
