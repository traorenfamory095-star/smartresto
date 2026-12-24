const STATUTS_TICKETS = ['en_attente', 'en_preparation', 'prete']

const TRANSITIONS_LIGNE = {
  en_attente: 'en_preparation',
  en_preparation: 'prete',
}

export function transitionLigneCuisineValide(de, vers) {
  return Object.hasOwn(TRANSITIONS_LIGNE, de) && TRANSITIONS_LIGNE[de] === vers
}

export function toutesLignesCuisinePretes(lignes = []) {
  return Array.isArray(lignes) && lignes.length > 0 && lignes.every((ligne) => ligne.statutCuisine === 'prete')
}

export function assemblerTicketsCuisine({ commandes = [], lignes = [], plats = [], tables = [] } = {}) {
  const commandesValides = Array.isArray(commandes) ? commandes : []
  const lignesValides = Array.isArray(lignes) ? lignes : []
  const platsValides = Array.isArray(plats) ? plats : []
  const tablesValides = Array.isArray(tables) ? tables : []
  const lignesParCommande = new Map()
  const platsParId = new Map(platsValides.map((plat) => [String(plat.id), plat]))
  const tablesParId = new Map(tablesValides.map((table) => [String(table.id), table]))

  for (const ligne of lignesValides) {
    const cle = String(ligne.commandeId)
    if (!lignesParCommande.has(cle)) lignesParCommande.set(cle, [])
    lignesParCommande.get(cle).push({
      ...ligne,
      plat: platsParId.get(String(ligne.platId)) ?? null,
    })
  }

  return commandesValides
    .filter((commande) => STATUTS_TICKETS.includes(commande.statut))
    .map((commande) => {
      const lignesDuTicket = lignesParCommande.get(String(commande.id)) ?? []
      return {
        ...commande,
        table: tablesParId.get(String(commande.tableId)) ?? null,
        lignes: lignesDuTicket,
        lignesPretes: lignesDuTicket.filter((ligne) => ligne.statutCuisine === 'prete').length,
      }
    })
    .sort((a, b) => String(a.creeLe ?? '').localeCompare(String(b.creeLe ?? '')))
}

// Les règles (transitions, lignes prêtes, rôles) sont vérifiées par l'API : ses refus arrivent
// avec un message lisible, affiché tel quel par la page.
export function useCuisine() {
  const { lire, modifier } = useApi()

  return {
    chargerTickets: () => lire('/cuisine/file', { avecPretes: true }),
    // Renvoie { ligne, commande } : `commande` est remplie quand cette ligne était la dernière à préparer.
    changerStatutLigne: (id, statutCuisine) => modifier(`/cuisine/lignes/${id}`, { statutCuisine }),
    changerStatutCommande: (id, statut) => modifier(`/cuisine/commandes/${id}`, { statut }),
  }
}
