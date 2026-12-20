// Règles pures des réservations, sans base de données : testées par Vitest.

export const DUREE_CRENEAU_MIN = 120          // une réservation occupe sa table 2 heures

export function enMinutes(heure) {
  const [h, m] = heure.split(':').map(Number)
  return h * 60 + m
}

// Deux réservations le même jour se chevauchent si leurs débuts sont à moins de 2 h d'écart.
export function seChevauchent(heureA, heureB) {
  return Math.abs(enMinutes(heureA) - enMinutes(heureB)) < DUREE_CRENEAU_MIN
}

// Jour de calendrier à Goma (UTC+2 toute l'année), au format AAAA-MM-JJ.
export function aujourdhuiGoma(maintenant = new Date()) {
  return new Date(maintenant.getTime() + 2 * 3600 * 1000).toISOString().slice(0, 10)
}

// Seuls ces changements de statut sont permis : une réservation se clôt une seule fois.
export function transitionPermise(avant, apres) {
  return avant === apres || (avant === 'confirmee' && ['annulee', 'terminee'].includes(apres))
}
