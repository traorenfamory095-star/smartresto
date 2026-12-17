import { ErreurApi } from '../../socle/erreurs.js'

export const TRANSITIONS = {
  en_attente: ['en_preparation', 'annulee'],
  en_preparation: ['prete', 'annulee'],
  prete: ['servie', 'annulee'],
  servie: ['payee', 'annulee'],
  payee: [],
  annulee: []
}

const ROLE_PAR_STATUT = {
  en_preparation: 'cuisinier',
  prete: 'cuisinier',
  servie: 'serveur',
  annulee: 'serveur',
  payee: 'caissier'
}

export function verifierRole(role, roleMetier) {
  if (!['admin', 'gerant', roleMetier].includes(role)) {
    throw new ErreurApi(403, 'Votre rôle ne permet pas cette action')
  }
}

export function verifierTransition(actuel, nouveau, role) {
  if (!Object.hasOwn(ROLE_PAR_STATUT, nouveau)) throw new ErreurApi(400, 'Statut inconnu', { statut: nouveau })
  verifierRole(role, ROLE_PAR_STATUT[nouveau])
  if (!TRANSITIONS[actuel].includes(nouveau)) {
    throw new ErreurApi(409, `Transition interdite : ${actuel} vers ${nouveau}`)
  }
}
