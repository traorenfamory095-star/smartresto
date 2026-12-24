// Logique du module Commandes. Propriétaire : Traoré.
// Les fonctions pures (sans Nuxt) sont exportées pour être testées : tests/commandes/.
import { infoStatut, transitionCommandeValide } from '../utils/statuts.js'

// --- Argent : on calcule en centimes (entiers) pour éviter 0.1 + 0.2 = 0.30000000000000004 ---
export const enCentimes = (montant) => Math.round(Number(montant) * 100) || 0

// calculerTotal([{ quantite: 2, prixUnitaire: 4.5 }, ...]) -> 9 (en dollars, exact au centime)
export function calculerTotal(lignes = []) {
  const centimes = lignes.reduce(
    (somme, l) => somme + enCentimes(l.prixUnitaire) * (Number(l.quantite) || 0),
    0,
  )
  return centimes / 100
}

// Une commande est « ouverte » tant qu'elle n'est ni payée ni annulée (la table est alors occupée).
export const estOuverte = (commande) => !['payee', 'annulee'].includes(commande.statut)

// Assemble commandes + lignes + tables + serveurs en UN passage (4 requêtes au total,
// pas une requête par commande).
export function assemblerCommandes({ commandes = [], lignes = [], tables = [], employes = [] }) {
  const lignesParCommande = new Map()
  for (const l of lignes) {
    if (!lignesParCommande.has(l.commandeId)) lignesParCommande.set(l.commandeId, [])
    lignesParCommande.get(l.commandeId).push(l)
  }
  const tableParId = new Map(tables.map((t) => [t.id, t]))
  const employeParId = new Map(employes.map((e) => [e.id, e]))

  return commandes.map((c) => {
    const lignesDeLaCommande = lignesParCommande.get(c.id) ?? []
    return {
      ...c,
      table: tableParId.get(c.tableId) ?? null,
      serveur: employeParId.get(c.serveurId) ?? null,
      lignes: lignesDeLaCommande,
      nbArticles: lignesDeLaCommande.reduce((s, l) => s + (Number(l.quantite) || 0), 0),
      total: calculerTotal(lignesDeLaCommande),
    }
  })
}

const sansAccent = (texte) =>
  String(texte ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

// filtrerCommandes(liste, { statut, tableId, date: '2026-10-21', recherche })
// Les filtres se combinent ; un filtre vide ('' ou null) est ignoré. Plus récentes d'abord.
export function filtrerCommandes(liste, { statut = '', tableId = '', date = '', recherche = '' } = {}) {
  const mot = sansAccent(recherche).trim()
  return liste
    .filter((c) => !statut || c.statut === statut)
    .filter((c) => !tableId || memeId(c.tableId, tableId))
    .filter((c) => !date || String(c.creeLe).startsWith(date))
    .filter((c) => {
      if (!mot) return true
      const texte = sansAccent(
        [`#${c.id}`, c.id, `table ${c.table?.numero ?? ''}`, c.serveur?.nom, c.note].join(' '),
      )
      return texte.includes(mot)
    })
    .sort((a, b) => String(b.creeLe).localeCompare(String(a.creeLe)))
}

// Total du service affiché sous la liste : les commandes annulées ne comptent pas.
export const totalDuService = (liste) =>
  calculerTotal(liste.filter((c) => c.statut !== 'annulee').map((c) => ({ quantite: 1, prixUnitaire: c.total })))

// Ce qu'on a le droit de faire sur une commande (CONTRIBUTING.md, section 3).
// Traoré écrit `servie` et `annulee` ; une commande payée ne s'annule jamais.
export function actionsDisponibles(statut) {
  return {
    peutServir: statut === 'prete',
    peutAnnuler: !['payee', 'annulee'].includes(statut),
    modifiable: statut === 'en_attente',
  }
}

// Assemble le détail : chaque ligne reçoit son plat et son total de ligne.
export function assemblerDetail({ commande, lignes = [], plats = [], table = null, serveur = null }) {
  const platParId = new Map(plats.map((p) => [p.id, p]))
  const lignesDetaillees = lignes.map((l) => ({
    ...l,
    plat: platParId.get(l.platId) ?? null,
    total: calculerTotal([l]),
  }))
  return {
    ...commande,
    table,
    serveur,
    lignes: lignesDetaillees,
    total: calculerTotal(lignes),
    catalogue: plats.filter((p) => p.disponible), // pour « Ajouter un plat »
  }
}

// Date et heure LOCALES au format des données ("2026-10-21T12:05:00"), sans fuseau.
export function maintenantLocal(date = new Date()) {
  const deux = (n) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${deux(date.getMonth() + 1)}-${deux(date.getDate())}T${deux(date.getHours())}:${deux(date.getMinutes())}:${deux(date.getSeconds())}`
}

// Les identifiants viennent de MongoDB : ce sont des textes (ObjectId), jamais des nombres.
// On compare donc toujours en chaîne, ce qui marche aussi avec d'anciens ids numériques.
export const memeId = (a, b) => a != null && b != null && String(a) === String(b)

// Crée une commande ET ses lignes en UNE seule requête : POST /commandes avec `lignes`.
//
// Le serveur fait tout le travail délicat : il vérifie la table et les plats, COPIE le prix
// de chaque plat (un prix envoyé par le client est refusé), met la commande « en_attente »,
// date la commande, et défait tout lui-même si une écriture échoue. On n'envoie donc ni
// prixUnitaire, ni statut, ni statutCuisine, ni creeLe.
//
// `api` = { lire, creer } (celles de useApi) : on les injecte pour tester sans réseau.
export async function creerCommandeAvecLignes(api, { tableId, serveurId, nbCouverts, note = '', lignes }) {
  if (!lignes?.length) throw new Error('Ajoutez au moins un plat.')
  if (!tableId) throw new Error('Choisissez une table.')

  // Vérification rapide côté client pour un message clair ; le serveur tranche de toute façon (409).
  const existantes = await api.lire('/commandes', { tableId: String(tableId) })
  if (existantes.some(estOuverte)) throw new Error('Cette table a déjà une commande en cours.')

  return api.creer('/commandes', {
    tableId: String(tableId),
    // Sans serveurId, le serveur prend l'utilisateur connecté.
    ...(serveurId != null && serveurId !== '' && { serveurId: String(serveurId) }),
    nbCouverts: Number(nbCouverts),
    note: note ?? '',
    lignes: lignes.map((l) => ({
      platId: String(l.platId),
      quantite: Number(l.quantite),
      remarque: l.remarque ?? '',
    })),
  })
}

// --- Modification des lignes (seulement tant que la commande est « en_attente ») ---
export const QUANTITE_MAX_LIGNE = 20

// Relit la commande sur le serveur : la cuisine a pu la démarrer depuis l'ouverture de la page.
async function garantirModifiable(api, commandeId) {
  const commande = await api.lire(`/commandes/${commandeId}`)
  if (!actionsDisponibles(commande.statut).modifiable) {
    throw new Error(
      `Cette commande est « ${infoStatut('commande', commande.statut).libelle} » : ses lignes ne peuvent plus être modifiées.`,
    )
  }
  return commande
}

// Change la quantité et/ou la remarque d'une ligne.
export async function modifierLigneCommande(api, commandeId, ligneId, { quantite, remarque } = {}) {
  await garantirModifiable(api, commandeId)
  const ligne = await api.lire(`/lignesCommande/${ligneId}`)
  if (!memeId(ligne.commandeId, commandeId)) throw new Error("Cette ligne n'appartient pas à cette commande.")

  const champs = {}
  if (quantite !== undefined) {
    const q = Math.floor(Number(quantite))
    if (!(q >= 1 && q <= QUANTITE_MAX_LIGNE)) {
      throw new Error(`La quantité doit être comprise entre 1 et ${QUANTITE_MAX_LIGNE}.`)
    }
    champs.quantite = q
  }
  if (remarque !== undefined) champs.remarque = String(remarque).slice(0, 120)
  if (!Object.keys(champs).length) return ligne
  return api.modifier(`/lignesCommande/${ligneId}`, champs)
}

// Retire une ligne. Une commande ne peut pas devenir vide : pour tout supprimer, on l'annule.
export async function retirerLigneCommande(api, commandeId, ligneId) {
  await garantirModifiable(api, commandeId)
  const lignes = await api.lire('/lignesCommande', { commandeId })
  if (!lignes.some((l) => memeId(l.id, ligneId))) throw new Error("Cette ligne n'existe plus.")
  if (lignes.length <= 1) {
    throw new Error('Une commande doit garder au moins une ligne. Annulez-la pour tout supprimer.')
  }
  await api.supprimer(`/lignesCommande/${ligneId}`)
}

// Ajoute un plat : si la commande le contient déjà, on augmente sa quantité (pas de doublon).
// Le prix unitaire est copié par le serveur depuis le plat : on ne l'envoie pas.
export async function ajouterPlatACommande(api, commandeId, platId, quantite = 1) {
  await garantirModifiable(api, commandeId)
  const plat = await api.lire(`/plats/${platId}`)
  if (!plat.disponible) throw new Error(`« ${plat.nom} » n'est plus disponible.`)

  const lignes = await api.lire('/lignesCommande', { commandeId })
  const existante = lignes.find((l) => memeId(l.platId, plat.id))
  if (existante) {
    const q = Math.min(existante.quantite + quantite, QUANTITE_MAX_LIGNE)
    return api.modifier(`/lignesCommande/${existante.id}`, { quantite: q })
  }
  return api.creer('/lignesCommande', {
    commandeId: String(commandeId),
    platId: String(plat.id),
    quantite,
    remarque: '',
  })
}

// Change le statut d'une commande en respectant le cycle de vie (CONTRIBUTING.md, section 3).
// On relit l'état réel avant d'écrire pour un message clair, mais c'est la route dédiée
// PATCH /commandes/:id/statut qui tranche (rôle, transition, modification simultanée → 409).
export async function changerStatutCommande(api, id, nouveauStatut) {
  const actuelle = await api.lire(`/commandes/${id}`)
  if (actuelle.statut === 'payee' && nouveauStatut === 'annulee') {
    throw new Error('Une commande payée ne peut pas être annulée.')
  }
  if (!transitionCommandeValide(actuelle.statut, nouveauStatut)) {
    throw new Error(
      `Impossible de passer cette commande de « ${infoStatut('commande', actuelle.statut).libelle} » à « ${infoStatut('commande', nouveauStatut).libelle} ».`,
    )
  }
  return api.modifier(`/commandes/${id}/statut`, { statut: nouveauStatut })
}

// Composable : chargements et actions du module. À appeler au niveau du setup.
export function useCommandes() {
  const { lire, creer, modifier, supprimer } = useApi()

  // Liste : 4 requêtes en parallèle, quel que soit le nombre de commandes.
  async function chargerListe() {
    const [commandes, lignes, tables, employes] = await Promise.all([
      lire('/commandes'),
      lire('/lignesCommande'),
      lire('/tables'),
      lire('/commandes/serveurs'), // les noms seulement : /employes est réservé aux gérants
    ])
    return assemblerCommandes({ commandes, lignes, tables, employes })
  }

  // Détail : la commande d'abord (404 si elle n'existe pas), puis le reste en parallèle.
  async function chargerDetail(id) {
    const commande = await lire(`/commandes/${id}`)
    const [lignes, plats, table, serveurs] = await Promise.all([
      lire('/lignesCommande', { commandeId: id }),
      lire('/plats'),
      lire(`/tables/${commande.tableId}`).catch(() => null),
      lire('/commandes/serveurs').catch(() => []),
    ])
    const serveur = serveurs.find((s) => memeId(s.id, commande.serveurId)) ?? null
    return assemblerDetail({ commande, lignes, plats, table, serveur })
  }

  const api = { lire, creer, modifier, supprimer }
  const creerCommande = (donnees) => creerCommandeAvecLignes(api, donnees)

  return {
    chargerListe,
    chargerDetail,
    creerCommande,
    modifierLigne: (commandeId, ligneId, champs) => modifierLigneCommande(api, commandeId, ligneId, champs),
    retirerLigne: (commandeId, ligneId) => retirerLigneCommande(api, commandeId, ligneId),
    ajouterPlat: (commandeId, platId, quantite) => ajouterPlatACommande(api, commandeId, platId, quantite),
    marquerServie: (id) => changerStatutCommande(api, id, 'servie'),
    annuler: (id) => changerStatutCommande(api, id, 'annulee'),
  }
}