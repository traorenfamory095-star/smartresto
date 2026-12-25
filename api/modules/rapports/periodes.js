import { ErreurApi } from '../../socle/erreurs.js'

const JOUR = /^\d{4}-\d{2}-\d{2}$/
const UN_JOUR_MS = 24 * 3600 * 1000
export const FUSEAU = '+02:00' // Goma, UTC+2 toute l'année

// Le début d'un jour à Goma, en vraie date (UTC).
export function debutDuJour(jour) {
  return new Date(`${jour}T00:00:00${FUSEAU}`)
}

export function aujourdhuiGoma(maintenant = new Date()) {
  return new Date(maintenant.getTime() + 2 * 3600 * 1000).toISOString().slice(0, 10)
}

// Vérifie un jour reçu dans l'URL : texte AAAA-MM-JJ et date qui existe.
export function verifierJour(valeur, champ) {
  if (typeof valeur !== 'string' || !JOUR.test(valeur) || Number.isNaN(debutDuJour(valeur).getTime())) {
    throw new ErreurApi(400, 'Paramètres invalides', { [champ]: 'format AAAA-MM-JJ attendu' })
  }
  return valeur
}

// [du 00:00 ; lendemain de au 00:00[ à Goma. « au » est inclus.
export function intervalle(du, au) {
  const debut = debutDuJour(verifierJour(du, 'du'))
  const fin = new Date(debutDuJour(verifierJour(au, 'au')).getTime() + UN_JOUR_MS)
  if (fin <= debut) throw new ErreurApi(400, 'Paramètres invalides', { au: 'doit être après du' })
  if (fin - debut > 366 * UN_JOUR_MS) throw new ErreurApi(400, 'Paramètres invalides', { au: 'un an au maximum' })
  return { debut, fin }
}