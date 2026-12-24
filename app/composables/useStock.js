// Ingrédients et mouvements de stock. Module : Ingrédients et stock (Julien).
//
// Règle de l'API : le stock d'un ingrédient ne change QUE par un mouvement
// (POST /mouvementsStock). Il n'est accepté ni par PATCH ni par PUT /ingredients/:id.
export function useStock() {
  const { lire, creer, modifier, supprimer } = useApi()

  return {
    listerIngredients: () => lire('/ingredients', { _sort: 'nom' }),
    lireIngredient: (id) => lire(`/ingredients/${id}`),
    creerIngredient: (formulaire) =>
      creer('/ingredients', { ...preparerIngredient(formulaire), stock: Number(formulaire.stock) }),
    modifierIngredient: (id, formulaire) => modifier(`/ingredients/${id}`, preparerIngredient(formulaire)),
    // L'API refuse (409) la suppression d'un ingrédient qui a des mouvements.
    supprimerIngredient: (id) => supprimer(`/ingredients/${id}`),
    listerFournisseurs: () => lire('/fournisseurs', { _sort: 'nom' }),
    // Du plus récent au plus ancien.
    listerMouvements: () => lire('/mouvementsStock', { _sort: 'date,id', _order: 'desc,desc' }),
    // L'API met elle-même le stock à jour et date le mouvement.
    creerMouvement: (mouvement) => creer('/mouvementsStock', mouvement),
  }
}

// ---- Fonctions pures (testées dans app/tests/stock) ----

// Mêmes valeurs que dans db/ingredients.json.
export const UNITES_STOCK = [
  { valeur: 'kg', libelle: 'Kilogramme (kg)' },
  { valeur: 'g', libelle: 'Gramme (g)' },
  { valeur: 'l', libelle: 'Litre (l)' },
  { valeur: 'ml', libelle: 'Millilitre (ml)' },
  { valeur: 'piece', libelle: 'Pièce' },
  { valeur: 'sachet', libelle: 'Sachet' },
  { valeur: 'paquet', libelle: 'Paquet' },
  { valeur: 'bouteille', libelle: 'Bouteille' },
]

// Garde dans la liste l'unité d'un ingrédient existant, même si elle n'est pas prévue.
export function unitesProposees(uniteActuelle) {
  if (!uniteActuelle || UNITES_STOCK.some((u) => u.valeur === uniteActuelle)) return UNITES_STOCK
  return [...UNITES_STOCK, { valeur: uniteActuelle, libelle: uniteActuelle }]
}

export const TYPES_MOUVEMENT = [
  { valeur: 'entree', libelle: 'Entrée' },
  { valeur: 'sortie', libelle: 'Sortie' },
  { valeur: 'ajustement', libelle: 'Ajustement' },
]

export function libelleMouvement(type) {
  return TYPES_MOUVEMENT.find((t) => t.valeur === type)?.libelle ?? type ?? '—'
}

export function formaterQuantite(valeur) {
  return new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 3 }).format(Number(valeur) || 0)
}

const estPositifOuNul = (valeur) =>
  valeur !== '' && valeur !== null && Number.isFinite(Number(valeur)) && Number(valeur) >= 0

// Champs modifiables d'un ingrédient, tels que l'API les attend (jamais le stock).
export function preparerIngredient(formulaire) {
  return {
    nom: formulaire.nom.trim(),
    unite: formulaire.unite,
    seuilAlerte: Number(formulaire.seuilAlerte),
    prixUnitaire: Number(formulaire.prixUnitaire),
    fournisseurId: formulaire.fournisseurId,
  }
}

// Renvoie le message de la première erreur, ou '' si tout est bon.
export function validerIngredient(formulaire, { avecStock = false } = {}) {
  const nom = formulaire.nom.trim()
  if (nom.length < 2 || nom.length > 80) return 'Le nom doit contenir entre 2 et 80 caractères.'
  if (!formulaire.unite) return 'Sélectionnez une unité.'
  if (!formulaire.fournisseurId) return 'Sélectionnez un fournisseur.'
  if (avecStock && !estPositifOuNul(formulaire.stock)) return 'Le stock initial doit être positif ou nul.'
  if (!estPositifOuNul(formulaire.seuilAlerte)) return 'Le seuil d’alerte doit être positif ou nul.'
  if (!estPositifOuNul(formulaire.prixUnitaire)) return 'Le prix unitaire doit être positif ou nul.'
  return ''
}

// Quantité à envoyer à l'API. Pour un ajustement, on saisit le stock compté :
// l'API attend l'écart signé avec le stock actuel (compté 8, stock 10 -> -2).
export function quantiteMouvement(type, saisie, stockActuel) {
  return type === 'ajustement' ? Number(saisie) - Number(stockActuel) : Number(saisie)
}

// Effet d'un mouvement enregistré sur le stock : +5, -3...
export function variationMouvement({ type, quantite }) {
  return type === 'sortie' ? -Number(quantite) : Number(quantite)
}

export function validerMouvement({ ingredientId, type, quantite, motif }, stockActuel) {
  if (!ingredientId) return 'Sélectionnez un ingrédient.'
  if (!estPositifOuNul(quantite)) return 'Saisissez une quantité valide.'
  if (type === 'ajustement') {
    if (Math.abs(quantiteMouvement(type, quantite, stockActuel)) < 1e-9) {
      return 'Le stock compté est identique au stock actuel.'
    }
  } else if (Number(quantite) === 0) {
    return 'La quantité doit être supérieure à zéro.'
  }
  if (type === 'sortie' && Number(quantite) > Number(stockActuel)) {
    return 'Stock insuffisant : la sortie dépasse la quantité disponible.'
  }
  if (!motif.trim()) return 'Indiquez le motif du mouvement.'
  return ''
}

// Jour local AAAA-MM-JJ, comparable à la valeur d'un champ date.
function jourLocal(date) {
  const d = new Date(date)
  const deux = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${deux(d.getMonth() + 1)}-${deux(d.getDate())}`
}

export function filtrerMouvements(mouvements, { ingredientId = '', type = '', du = '', au = '', motif = '' } = {}) {
  const terme = motif.trim().toLowerCase()
  return mouvements.filter((m) => {
    if (ingredientId && String(m.ingredientId) !== ingredientId) return false
    if (type && m.type !== type) return false
    if (du && jourLocal(m.date) < du) return false
    if (au && jourLocal(m.date) > au) return false
    return !terme || (m.motif ?? '').toLowerCase().includes(terme)
  })
}
