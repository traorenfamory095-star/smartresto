import { describe, it, expect } from 'vitest'
import { creerCommandeAvecLignes, maintenantLocal, memeId } from '../../composables/useCommandes.js'

// Identifiants MongoDB : du texte (ObjectId), comme ceux de db/ après « npm run db:import ».
const TABLE = '650000003915396b00000004'
const SERVEUR = '65000000d06d460f00000003'

const donnees = {
  tableId: TABLE,
  serveurId: SERVEUR,
  nbCouverts: '2', // vient d'un <input type="number"> : texte
  note: 'Allergie',
  lignes: [
    { platId: '650000009379f7e00000000d', nom: 'Tilapia', quantite: 2, prixUnitaire: 11, remarque: 'Grillé' },
    { platId: '650000009379f7e000000011', nom: 'Café', quantite: 1, prixUnitaire: 2, remarque: '' },
  ],
}

// Faux serveur en mémoire : il note chaque requête.
function fauxApi({ commandesDeLaTable = [], echec = null } = {}) {
  const journal = { lectures: [], crees: [] }
  return {
    journal,
    async lire(chemin, parametres) {
      journal.lectures.push([chemin, parametres])
      return commandesDeLaTable
    },
    async creer(chemin, corps) {
      if (echec) throw echec
      journal.crees.push([chemin, corps])
      return { id: '6b24463d111e2b99d4a49d4a', statut: 'en_attente', ...corps }
    },
  }
}

describe('creerCommandeAvecLignes : une seule requête', () => {
  it('envoie POST /commandes avec les lignes, en une fois', async () => {
    const api = fauxApi()
    const c = await creerCommandeAvecLignes(api, donnees)
    expect(api.journal.crees).toHaveLength(1)
    const [chemin, corps] = api.journal.crees[0]
    expect(chemin).toBe('/commandes')
    expect(corps).toEqual({
      tableId: TABLE,
      serveurId: SERVEUR,
      nbCouverts: 2,
      note: 'Allergie',
      lignes: [
        { platId: '650000009379f7e00000000d', quantite: 2, remarque: 'Grillé' },
        { platId: '650000009379f7e000000011', quantite: 1, remarque: '' },
      ],
    })
    expect(c.id).toBe('6b24463d111e2b99d4a49d4a')
  })

  it('n’envoie jamais prixUnitaire, statut, statutCuisine ni creeLe : c’est le serveur qui décide', async () => {
    const api = fauxApi()
    await creerCommandeAvecLignes(api, donnees)
    const [, corps] = api.journal.crees[0]
    for (const champ of ['statut', 'creeLe', 'prixUnitaire']) expect(corps).not.toHaveProperty(champ)
    for (const ligne of corps.lignes) {
      expect(ligne).not.toHaveProperty('prixUnitaire')
      expect(ligne).not.toHaveProperty('statutCuisine')
      expect(ligne).not.toHaveProperty('nom')
    }
  })

  it('garde les identifiants en texte (pas de Number())', async () => {
    const api = fauxApi()
    await creerCommandeAvecLignes(api, donnees)
    const [, corps] = api.journal.crees[0]
    expect(typeof corps.tableId).toBe('string')
    expect(typeof corps.lignes[0].platId).toBe('string')
    expect(api.journal.lectures[0]).toEqual(['/commandes', { tableId: TABLE }])
  })

  it('laisse le serveur choisir l’utilisateur connecté quand serveurId est absent', async () => {
    const api = fauxApi()
    await creerCommandeAvecLignes(api, { ...donnees, serveurId: null })
    expect(api.journal.crees[0][1]).not.toHaveProperty('serveurId')
  })

  it('transmet tel quel le refus du serveur (ex. 409), sans rien défaire à la main', async () => {
    const refus = Object.assign(new Error('Cette table a déjà une commande en cours'), { statut: 409 })
    const api = fauxApi({ echec: refus })
    await expect(creerCommandeAvecLignes(api, donnees)).rejects.toBe(refus)
  })
})

describe('creerCommandeAvecLignes : règles côté client', () => {
  it('refuse une table qui a déjà une commande ouverte, sans rien créer', async () => {
    const api = fauxApi({ commandesDeLaTable: [{ id: 'x', statut: 'prete' }] })
    await expect(creerCommandeAvecLignes(api, donnees)).rejects.toThrow('déjà une commande')
    expect(api.journal.crees).toEqual([])
  })
  it('accepte une table dont les commandes sont payées ou annulées', async () => {
    const api = fauxApi({ commandesDeLaTable: [{ statut: 'payee' }, { statut: 'annulee' }] })
    await expect(creerCommandeAvecLignes(api, donnees)).resolves.toBeTruthy()
  })
  it('refuse un panier vide', async () => {
    await expect(creerCommandeAvecLignes(fauxApi(), { ...donnees, lignes: [] })).rejects.toThrow('au moins un plat')
  })
  it('refuse une commande sans table', async () => {
    await expect(creerCommandeAvecLignes(fauxApi(), { ...donnees, tableId: '' })).rejects.toThrow('table')
  })
})

describe('memeId', () => {
  it('compare des identifiants en texte, même mélangés à d’anciens nombres', () => {
    expect(memeId('650000003915396b00000001', '650000003915396b00000001')).toBe(true)
    expect(memeId(6, '6')).toBe(true)
    expect(memeId('a', 'b')).toBe(false)
    expect(memeId(null, null)).toBe(false)
  })
})

describe('maintenantLocal', () => {
  it('formate comme les données du projet', () => {
    expect(maintenantLocal(new Date(2026, 9, 21, 9, 5, 7))).toBe('2026-10-21T09:05:07')
  })
})
