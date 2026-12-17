const INTERDITS = new Set(['__v', 'motDePasse', 'motDePasseHash'])

// Appliqué à toutes les réponses : _id devient id, les mots de passe ne sortent jamais.
// Fonctionne avec les documents Mongoose, les résultats .lean() et les agrégations.
export function formaterJson(cle, valeur) {
  if (INTERDITS.has(cle)) return undefined
  if (valeur && typeof valeur === 'object' && !Array.isArray(valeur) && Object.hasOwn(valeur, '_id')) {
    const { _id, ...reste } = valeur
    // Dans un $group, _id n'est pas forcément un identifiant : on le garde sous le nom id.
    return { id: _id, ...reste }
  }
  return valeur
}
