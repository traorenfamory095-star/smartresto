export function useTables(){
    const { lire, creer, modifier, supprimer } = useApi()


    // TABLES : lecture et CRUD
    async function recupererTables() {
        return await lire('/tables')
    }
    async function creerTable(donnees) {
        return await creer('/tables', donnees)
    }
    async function modifierTable(id, donnees) {
        return await modifier(`/tables/${id}`, donnees)
    }
    async function supprimerTable(id) {
        return await supprimer(`/tables/${id}`)
    }

    // COMMANNDES : lecture seul pour calculer l'occupation
    async function recupererCommandes() {
        return await lire('/commandes')
    }

    // Tables actives assez grandes et libres sur ce créneau, les plus petites d'abord.
    // Route publique : la page /reserver l'utilise sans connexion.
    async function recupererTablesDisponibles({ date, heure, personnes }) {
        return await lire('/tables/disponibles', { date, heure, personnes })
    }

    // RESERVATIONS : lecture (employés connectés) et CRUD
    // parametres : filtres de l'API, par exemple { date: '2026-12-24', statut: 'confirmee' }
    async function recupererReservations(parametres) {
        return await lire('/reservations', parametres)
    }
    async function creerReservation(donnees) {
        return await creer('/reservations', donnees)
    }
    async function modifierReservation(id, donnees) {
        return await modifier(`/reservations/${id}`, donnees)
    }

    // Annulation logique : on conserve la réservation
    async function annulerReservation(id) {
        return await modifier(`/reservations/${id}`, {statut: 'annulee',})
    }
    return{
        recupererTables,
        recupererTablesDisponibles,
        creerTable,
        modifierTable,
        supprimerTable,
        recupererCommandes,
        recupererReservations,
        creerReservation,
        modifierReservation,
        annulerReservation,
    }
}