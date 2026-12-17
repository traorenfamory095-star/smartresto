import { ErreurApi } from './erreurs.js'

// Ne garde que les champs prévus. Tout champ inconnu est refusé.
export function champsAutorises(corps, permis) {
  if (!corps || typeof corps !== 'object' || Array.isArray(corps)) {
    throw new ErreurApi(400, 'Un objet JSON est attendu')
  }
  const inconnus = Object.keys(corps).filter((cle) => !permis.includes(cle))
  if (inconnus.length) {
    throw new ErreurApi(400, 'Champs non autorisés', Object.fromEntries(inconnus.map((c) => [c, 'non autorisé'])))
  }
  return corps
}
