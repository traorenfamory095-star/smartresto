export function useFournisseurs() {
  const api = useApi()

  const lister = () => api.lire('/fournisseurs')
  const lire = (id) => api.lire(`/fournisseurs/${id}`)
  const creer = (f) => api.creer('/fournisseurs', f)
  const modifier = (id, f) => api.modifier(`/fournisseurs/${id}`, f)

  async function supprimer(id) {
    const appros = await api.lire('/approvisionnements', { fournisseurId: id })
    if (appros.length > 0) throw new Error('Ce fournisseur a des approvisionnements, impossible à supprimer.')
    return api.supprimer(`/fournisseurs/${id}`)
  }

  const listerAppro = () => api.lire('/approvisionnements', { _sort: 'dateCommande', _order: 'desc' })
  const lireAppro = (id) => api.lire(`/approvisionnements/${id}`)
  const creerAppro = (a) => api.creer('/approvisionnements', a)

  async function receptionner(appro) {
    if (appro.statut !== 'commande') throw new Error('Cet approvisionnement est déjà traité.')
    return api.modifier(`/approvisionnements/${appro.id}/recevoir`, {})
  }

  return { lister, lire, creer, modifier, supprimer, listerAppro, lireAppro, creerAppro, receptionner }
}

// ---- Fonctions pures ----
export function calculerTotalAppro(lignes) {
  return lignes.reduce((s, l) => s + Number(l.quantite) * Number(l.prixUnitaire), 0)
}

export function validerLignesAppro(lignes, fournisseurId, ingredients) {
  if (fournisseurId === null || fournisseurId === undefined || fournisseurId === '') {
    return 'Choisissez un fournisseur.'
  }
  if (!Array.isArray(ingredients) || ingredients.length === 0) {
    return "Aucun ingrédient n'est associé à ce fournisseur."
  }
  if (!Array.isArray(lignes) || lignes.length === 0) {
    return 'Ajoutez au moins une ligne.'
  }

  for (const [index, ligne] of lignes.entries()) {
    if (ligne.ingredientId === null || ligne.ingredientId === undefined || ligne.ingredientId === '') {
      return `Ligne ${index + 1} : choisissez un ingrédient.`
    }
    if (!ingredients.some(ingredient => String(ingredient.id) === String(ligne.ingredientId))) {
      return `Ligne ${index + 1} : cet ingrédient n'est pas proposé par le fournisseur choisi.`
    }
    if (!Number.isFinite(Number(ligne.quantite)) || Number(ligne.quantite) <= 0) {
      return `Ligne ${index + 1} : la quantité doit être supérieure à zéro.`
    }
    if (ligne.prixUnitaire === null || ligne.prixUnitaire === undefined || ligne.prixUnitaire === '' ||
      !Number.isFinite(Number(ligne.prixUnitaire)) || Number(ligne.prixUnitaire) < 0) {
      return `Ligne ${index + 1} : le prix doit être un nombre positif ou nul.`
    }
  }
  return null
}

export function filtrerFournisseurs(fournisseurs, { recherche = '', categorie = '' } = {}) {
  return fournisseurs.filter(f => {
    if (recherche && !f.nom.toLowerCase().includes(recherche.toLowerCase())) return false
    if (categorie && f.categorie !== categorie) return false
    return true
  })
}
