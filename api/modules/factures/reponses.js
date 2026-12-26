// Contrat JSON explicite : les futurs champs techniques du module
// (verrous, opérations de reprise, etc.) ne seront pas exposés.
export function reponseFacture(facture) {
  return {
    id: String(facture._id),
    commandeId: String(facture.commandeId),
    numero: facture.numero,
    sousTotal: facture.sousTotal,
    remise: facture.remise,
    taxe: facture.taxe,
    total: facture.total,
    statut: facture.statut,
    creeLe: facture.creeLe
  }
}

export function reponsePaiement(paiement) {
  return {
    id: String(paiement._id),
    factureId: String(paiement.factureId),
    montant: paiement.montant,
    mode: paiement.mode,
    date: paiement.date
  }
}
