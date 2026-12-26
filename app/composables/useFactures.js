// ======================================================
// LOGIQUE MÉTIER PURE
// ======================================================

export function arrondirMonnaie(montant) {
  return Math.round(Number(montant) * 100) / 100
}

export function totalPaiements(paiements = []) {
  const total = paiements.reduce((somme, paiement) => {
    return somme + Number(paiement.montant || 0)
  }, 0)

  return arrondirMonnaie(total)
}

export function resteAPayer(
  totalFacture,
  paiements = []
) {
  const reste =
    Number(totalFacture) -
    totalPaiements(paiements)

  return Math.max(
    0,
    arrondirMonnaie(reste)
  )
}

export function calculerMontants(
  lignes = [],
  remisePourcentage = 0,
  tauxTaxe = 16
) {
  const sousTotal = arrondirMonnaie(
    lignes.reduce((somme, ligne) => {
      return (
        somme +
        Number(ligne.prixUnitaire) *
          Number(ligne.quantite)
      )
    }, 0)
  )

  const pourcentage = Math.max(
    0,
    Math.min(
      100,
      Number(remisePourcentage) || 0
    )
  )

  const remise = arrondirMonnaie(
    (sousTotal * pourcentage) / 100
  )

  const baseTaxable = arrondirMonnaie(
    sousTotal - remise
  )

  const taxe = arrondirMonnaie(
    (baseTaxable * Number(tauxTaxe)) / 100
  )

  const total = arrondirMonnaie(
    baseTaxable + taxe
  )

  return {
    sousTotal,
    remise,
    taxe,
    total,
  }
}

// Ancienne fonction pure, conservée pour les tests historiques. Ne pas utiliser pour créer une facture.
export function genererNumeroFacture(
  factures = [],
  annee = new Date().getFullYear()
) {
  const prefixe = `F-${annee}-`

  const sequences = factures
    .map((facture) => facture.numero)
    .filter((numero) =>
      numero?.startsWith(prefixe)
    )
    .map((numero) =>
      Number(numero.split('-').at(-1))
    )
    .filter((numero) =>
      Number.isInteger(numero)
    )

  const prochaineSequence =
    sequences.length > 0
      ? Math.max(...sequences) + 1
      : 1

  return `${prefixe}${String(
    prochaineSequence
  ).padStart(4, '0')}`
}


// ======================================================
// CONTRAT API + INTENTION DE PAIEMENT LOCALE
// ======================================================

// Le socle conserve le code HTTP et l'erreur d'origine dans cause.
export function detailsErreurFacturation(erreur) {
  return erreur?.cause?.data?.details ?? erreur?.cause?.response?._data?.details ?? {}
}

export function nouvelleClePaiement() {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID()
  }
  if (typeof globalThis.crypto?.getRandomValues !== 'function') {
    throw new Error('Génération sécurisée de la clé de paiement indisponible')
  }
  const octets = globalThis.crypto.getRandomValues(new Uint8Array(16))
  return 'p-' + Array.from(octets, o => o.toString(16).padStart(2, '0')).join('')
}

const prefixeIntention = 'smartresto-intention-paiement:'
const cleStockage = factureId => prefixeIntention + String(factureId)

export function lireIntentionPaiement(stockage, factureId) {
  const valeur = stockage.getItem(cleStockage(factureId))
  if (valeur === null) return null
  const intention = JSON.parse(valeur)
  if (intention?.factureId !== String(factureId) ||
      typeof intention.cleIdempotence !== 'string' ||
      !/^[a-zA-Z0-9_.:-]{1,128}$/.test(intention.cleIdempotence) ||
      typeof intention.montant !== 'number' || !Number.isFinite(intention.montant) ||
      intention.montant <= 0 ||
      !['especes', 'mobile_money', 'carte'].includes(intention.mode)) {
    throw new Error('Intention de paiement locale invalide : contactez le responsable de la caisse')
  }
  return intention
}

// Une intention non confirmée conserve sa clé et ses données, même après rechargement.
export function memoriserIntentionPaiement(stockage, factureId, montant, mode, genererCle = nouvelleClePaiement) {
  const existante = lireIntentionPaiement(stockage, factureId)
  if (existante) return existante

  const intention = {
    factureId: String(factureId), montant, mode, cleIdempotence: genererCle()
  }
  stockage.setItem(cleStockage(factureId), JSON.stringify(intention))
  return intention
}

export function effacerIntentionPaiement(stockage, factureId, cleIdempotence) {
  const existante = lireIntentionPaiement(stockage, factureId)
  if (existante?.cleIdempotence === cleIdempotence) {
    stockage.removeItem(cleStockage(factureId))
  }
}

// Injection du client commun pour tester le contrat sans Nuxt.
export function creerClientFacturation({ lire, creer, modifier }) {
  return {
    listerFactures: (parametres = {}) => lire('/factures', parametres),
    obtenirFacture: id => lire('/factures/' + String(id)),
    obtenirCommande: id => lire('/commandes/' + String(id)),
    listerPaiements: factureId => lire('/paiements', { factureId: String(factureId) }),
    listerCommandes: (parametres = {}) => lire('/commandes', parametres),
    listerLignesCommande: commandeId => lire('/lignesCommande', { commandeId: String(commandeId) }),
    creerFacture: ({ commandeId, remisePourcentage = 0 }) =>
      creer('/factures', { commandeId: String(commandeId), remisePourcentage }),
    creerPaiement: ({ factureId, montant, mode, cleIdempotence }) =>
      creer('/paiements', { factureId: String(factureId), montant, mode, cleIdempotence }),
    cloturerFacture: id => modifier('/factures/' + String(id) + '/cloturer', {})
  }
}

export function useFactures() {
  return {
    ...creerClientFacturation(useApi()),
    // Les calculs locaux ne servent qu'à l'aperçu de la nouvelle facture.
    calculerMontants,
    totalPaiements,
    resteAPayer,
    detailsErreurFacturation,
    lireIntentionPaiement,
    memoriserIntentionPaiement,
    effacerIntentionPaiement
  }
}
