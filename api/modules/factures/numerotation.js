// Goma est à UTC+2. Le fuseau horaire de la machine n'intervient pas.
export function anneeFacturation(date = new Date()) {
  if (!(date instanceof Date) || !Number.isFinite(date.getTime())) {
    throw new RangeError('Date de facturation invalide')
  }
  const annee = new Date(date.getTime() + 2 * 60 * 60 * 1000).getUTCFullYear()
  verifierAnnee(annee)
  return annee
}

function verifierAnnee(annee) {
  if (!Number.isInteger(annee) || annee < 1000 || annee > 9999) {
    throw new RangeError('Année de facturation invalide')
  }
}

export function prefixeFacture(annee) {
  verifierAnnee(annee)
  return `F-${annee}-`
}

export function formaterNumeroFacture(annee, sequence) {
  const prefixe = prefixeFacture(annee)
  if (!Number.isSafeInteger(sequence) || sequence < 1) {
    throw new RangeError('Séquence de facture invalide')
  }
  return prefixe + String(sequence).padStart(4, '0')
}

export function plusGrandeSequence(factures, annee) {
  const prefixe = prefixeFacture(annee)
  let maximum = 0

  for (const facture of factures) {
    if (typeof facture?.numero !== 'string') {
      throw new Error('Numéro de facture historique manquant ou invalide')
    }
    if (!facture.numero.startsWith(prefixe)) continue

    const suffixe = facture.numero.slice(prefixe.length)
    if (!/^\d{4,}$/.test(suffixe)) {
      throw new Error(`Numéro de facture invalide : ${facture.numero}`)
    }

    const sequence = Number(suffixe)
    if (!Number.isSafeInteger(sequence) || sequence < 1) {
      throw new RangeError(`Séquence historique invalide : ${facture.numero}`)
    }
    maximum = Math.max(maximum, sequence)
  }

  return maximum
}
