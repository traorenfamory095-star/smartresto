export function validerPlat(donnees) {
  const erreurs = {}
  if (String(donnees?.nom ?? '').trim().length < 2) {
    erreurs.nom = 'Le nom doit contenir au moins 2 caractères.'
  }
  if (!donnees?.categorieId) {
    erreurs.categorieId = 'Choisissez une catégorie.'
  }
  const prix = Number(donnees?.prix)
  if (!Number.isFinite(prix) || prix <= 0) {
    erreurs.prix = 'Le prix doit être supérieur à 0.'
  }
  const temps = Number(donnees?.tempsPreparationMin)
  if (!Number.isInteger(temps) || temps < 1) {
    erreurs.tempsPreparationMin = 'Le temps doit être un nombre entier positif.'
  }
  return erreurs
}
