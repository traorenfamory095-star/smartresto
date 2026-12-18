import { describe, it, expect } from 'vitest'
import { changerStatutCommande, ajouterPlatACommande } from '../../composables/useCommandes.js'

const ID = '650000007cefc05100000017'

// Les changements de statut passent par la route dédiée PATCH /commandes/:id/statut.
const fauxApi = (statut) => {
  const ecritures = []
  return {
    ecritures,
    lire: async () => ({ id: ID, statut }),
    modifier: async (chemin, champs) => { ecritures.push([chemin, champs]); return champs },
  }
}

describe('marquer servie', () => {
  it('passe de « prete » à « servie »', async () => {
    const api = fauxApi('prete')
    await changerStatutCommande(api, ID, 'servie')
    expect(api.ecritures).toEqual([[`/commandes/${ID}/statut`, { statut: 'servie' }]])
  })
  for (const statut of ['en_attente', 'en_preparation', 'servie', 'payee', 'annulee']) {
    it(`est refusé depuis « ${statut} »`, async () => {
      const api = fauxApi(statut)
      await expect(changerStatutCommande(api, ID, 'servie')).rejects.toThrow('Impossible de passer')
      expect(api.ecritures).toEqual([])
    })
  }
})

describe('annuler', () => {
  for (const statut of ['en_attente', 'en_preparation', 'prete', 'servie']) {
    it(`est possible depuis « ${statut} »`, async () => {
      const api = fauxApi(statut)
      await changerStatutCommande(api, ID, 'annulee')
      expect(api.ecritures).toEqual([[`/commandes/${ID}/statut`, { statut: 'annulee' }]])
    })
  }
  it('est refusé pour une commande payée, avec un message clair', async () => {
    const api = fauxApi('payee')
    await expect(changerStatutCommande(api, ID, 'annulee')).rejects.toThrow('payée ne peut pas être annulée')
    expect(api.ecritures).toEqual([])
  })
  it('est refusé pour une commande déjà annulée', async () => {
    await expect(changerStatutCommande(fauxApi('annulee'), ID, 'annulee')).rejects.toThrow()
  })
})
describe('refus du serveur', () => {
  it('laisse remonter le message de l’API (ex. 409 si un collègue a changé la commande)', async () => {
    const refus = Object.assign(new Error('La commande vient d\'être modifiée, rechargez-la'), { statut: 409 })
    const api = { lire: async () => ({ id: ID, statut: 'prete' }), modifier: async () => { throw refus } }
    await expect(changerStatutCommande(api, ID, 'servie')).rejects.toBe(refus)
  })
})

describe('ajouterPlatACommande', () => {
  const PLAT = '650000009379f7e000000001'
  const api = (lignes = []) => {
    const ecritures = []
    return {
      ecritures,
      async lire(chemin) {
        if (chemin.startsWith('/commandes/')) return { id: ID, statut: 'en_attente' }
        if (chemin.startsWith('/plats/')) return { id: PLAT, nom: 'Salade', prix: 3.5, disponible: true }
        return lignes
      },
      async creer(chemin, corps) { ecritures.push(['POST', chemin, corps]); return corps },
      async modifier(chemin, corps) { ecritures.push(['PATCH', chemin, corps]); return corps },
    }
  }
  it('crée la ligne sans prixUnitaire ni statutCuisine', async () => {
    const a = api()
    await ajouterPlatACommande(a, ID, PLAT)
    expect(a.ecritures).toEqual([['POST', '/lignesCommande', { commandeId: ID, platId: PLAT, quantite: 1, remarque: '' }]])
  })
  it('augmente la quantité si le plat est déjà dans la commande', async () => {
    const a = api([{ id: 'l1', platId: PLAT, quantite: 2 }])
    await ajouterPlatACommande(a, ID, PLAT)
    expect(a.ecritures).toEqual([['PATCH', '/lignesCommande/l1', { quantite: 3 }]])
  })
})
