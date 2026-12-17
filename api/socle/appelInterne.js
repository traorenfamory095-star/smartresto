import { config } from '../config.js'
import { ErreurApi } from './erreurs.js'

// Appel vers le module d'un collègue, en recopiant le jeton. Les erreurs remontent telles quelles.
// Exemple : await appelApi(req, 'PATCH', `/commandes/${id}/statut`, { statut: 'prete' })
export async function appelApi(req, methode, chemin, corps) {
  const reponse = await fetch(`http://127.0.0.1:${config.port}${chemin}`, {
    method: methode,
    headers: {
      'Content-Type': 'application/json',
      ...(req.headers.authorization && { Authorization: req.headers.authorization })
    },
    body: corps === undefined ? undefined : JSON.stringify(corps)
  })
  const resultat = reponse.status === 204 ? null : await reponse.json()
  if (!reponse.ok) throw new ErreurApi(reponse.status, resultat.message, resultat.details)
  return resultat
}
