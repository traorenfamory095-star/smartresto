export const TYPES = ['entree', 'sortie', 'ajustement'];

// Variation signée du stock, ou null si les données sont invalides
export function calculerDelta(type, quantite) {
  if (typeof quantite !== 'number' || !Number.isFinite(quantite) || quantite === 0) return null;
  if (type === 'entree') return quantite > 0 ? quantite : null;
  if (type === 'sortie') return quantite > 0 ? -quantite : null;
  if (type === 'ajustement') return quantite;
  return null;
}

// Valeur calculée, jamais stockée
export const estEnAlerte = (ingredient) => ingredient.stock <= ingredient.seuilAlerte;
