export const TAUX_TAXE = 16

// Convertit un Number décimal en fraction exacte à partir de son écriture.
// Exemple : 1.25 devient 125/100. Les notations scientifiques sont acceptées.
function fractionDecimale(nombre) {
  const [mantisse, exposant = '0'] = nombre.toString().split('e')
  const [entier, decimales = ''] = mantisse.split('.')
  const coefficient = BigInt(entier + decimales)
  const puissance = Number(exposant) - decimales.length

  return puissance >= 0
    ? [coefficient * 10n ** BigInt(puissance), 1n]
    : [coefficient, 10n ** BigInt(-puissance)]
}

// Arrondi au plus proche, les demi-centimes étant arrondis vers le haut.
// Cette fonction reçoit uniquement des valeurs entières non négatives.
function arrondirDivision(numerateur, denominateur) {
  return (2n * numerateur + denominateur) / (2n * denominateur)
}

function montantDepuisCentimes(centimes) {
  const entier = Number(centimes)
  const montant = entier / 100

  if (!Number.isSafeInteger(entier) || BigInt(Math.round(montant * 100)) !== centimes) {
    throw new RangeError('Montant hors limites')
  }
  return montant
}

export function verifierRemise(remisePourcentage) {
  if (typeof remisePourcentage !== 'number' ||
      !Number.isFinite(remisePourcentage) ||
      remisePourcentage < 0 || remisePourcentage > 100) {
    throw new RangeError('La remise doit être un nombre compris entre 0 et 100')
  }
}

// Aucun accès à MongoDB ou Express : cette règle est testable indépendamment.
export function calculerMontants(lignes, remisePourcentage = 0) {
  verifierRemise(remisePourcentage)
  if (!Array.isArray(lignes) || lignes.length === 0) {
    throw new RangeError('Une facture doit contenir au moins une ligne')
  }

  let somme = 0n
  let denominateur = 1n

  for (const ligne of lignes) {
    const { prixUnitaire, quantite } = ligne ?? {}
    if (!Number.isFinite(prixUnitaire) || prixUnitaire < 0 ||
        !Number.isSafeInteger(quantite) || quantite < 1) {
      throw new RangeError('Prix ou quantité de ligne invalide')
    }

    const [prix, base] = fractionDecimale(prixUnitaire)
    if (base > denominateur) {
      somme *= base / denominateur
      denominateur = base
    }
    somme += prix * BigInt(quantite) * (denominateur / base)
  }

  const sousTotal = arrondirDivision(somme * 100n, denominateur)
  const [pourcentage, basePourcentage] = fractionDecimale(remisePourcentage)
  const remise = arrondirDivision(sousTotal * pourcentage, basePourcentage * 100n)
  const baseTaxable = sousTotal - remise
  const taxe = arrondirDivision(baseTaxable * BigInt(TAUX_TAXE), 100n)
  const total = baseTaxable + taxe

  return {
    sousTotal: montantDepuisCentimes(sousTotal),
    remise: montantDepuisCentimes(remise),
    taxe: montantDepuisCentimes(taxe),
    total: montantDepuisCentimes(total)
  }
}
