import { describe, expect, it, vi } from 'vitest'
import {
  creerClientFacturation, detailsErreurFacturation,
  lireIntentionPaiement, memoriserIntentionPaiement, effacerIntentionPaiement
} from '../../composables/useFactures.js'

const id = '650000000000000000000001'
const autreId = '650000000000000000000002'

function stockageMemoire() {
  const donnees = new Map()
  return {
    getItem: cle => donnees.get(cle) ?? null,
    setItem: (cle, valeur) => donnees.set(cle, valeur),
    removeItem: cle => donnees.delete(cle)
  }
}

describe('Client Facturation Nuxt', () => {
  it('ne transmet ni numéro, ni montant calculé, ni date lors de la création', async () => {
    const creer = vi.fn()
    const client = creerClientFacturation({ creer })
    await client.creerFacture({
      commandeId: id, remisePourcentage: 10, total: 100, numero: 'F-2026-0019',
      sousTotal: 20, taxe: 2, statut: 'payee', creeLe: '2026-01-01'
    })
    expect(creer).toHaveBeenCalledWith('/factures', { commandeId: id, remisePourcentage: 10 })
  })

  it('conserve les ObjectId en texte pour les lectures', async () => {
    const lire = vi.fn()
    const client = creerClientFacturation({ lire })
    await client.obtenirFacture(id)
    await client.listerLignesCommande(id)
    await client.listerPaiements(id)
    expect(lire).toHaveBeenNthCalledWith(1, '/factures/' + id)
    expect(lire).toHaveBeenNthCalledWith(2, '/lignesCommande', { commandeId: id })
    expect(lire).toHaveBeenNthCalledWith(3, '/paiements', { factureId: id })
  })

  it('transmet la clé d’idempotence et uniquement les champs du contrat Paiement', async () => {
    const creer = vi.fn()
    const client = creerClientFacturation({ creer })
    await client.creerPaiement({ factureId: id, montant: 5, mode: 'carte', date: '2026-01-01', cleIdempotence: 'cle-1' })
    expect(creer).toHaveBeenCalledWith('/paiements', {
      factureId: id, montant: 5, mode: 'carte', cleIdempotence: 'cle-1'
    })
  })

  it('demande la clôture serveur, sans modifier directement le statut de la commande', async () => {
    const modifier = vi.fn()
    const client = creerClientFacturation({ modifier })
    await client.cloturerFacture(id)
    expect(modifier).toHaveBeenCalledTimes(1)
    expect(modifier).toHaveBeenCalledWith('/factures/' + id + '/cloturer', {})
  })

  it('récupère les détails de paiement enregistré dans l’erreur du socle', () => {
    const erreur = { cause: { data: { details: { paiementEnregistre: true, factureId: id } } } }
    expect(detailsErreurFacturation(erreur)).toEqual({ paiementEnregistre: true, factureId: id })
    expect(detailsErreurFacturation(new Error('réseau'))).toEqual({})
  })
})

describe('Intention persistée de paiement', () => {
  it('garde la même clé et les mêmes données lors d’une tentative répétée', () => {
    const stockage = stockageMemoire()
    const generer = vi.fn(() => 'cle-1')
    const intention = memoriserIntentionPaiement(stockage, id, 5, 'especes', generer)
    expect(lireIntentionPaiement(stockage, id)).toEqual(intention)
    expect(memoriserIntentionPaiement(stockage, id, 7, 'carte', generer)).toEqual(intention)
    expect(generer).toHaveBeenCalledTimes(1)
  })

  it('ne supprime que l’intention correspondant à la clé confirmée', () => {
    const stockage = stockageMemoire()
    const intention = memoriserIntentionPaiement(stockage, id, 5, 'especes', () => 'cle-1')
    effacerIntentionPaiement(stockage, id, 'autre-cle')
    expect(lireIntentionPaiement(stockage, id)).toEqual(intention)
    effacerIntentionPaiement(stockage, id, 'cle-1')
    expect(lireIntentionPaiement(stockage, id)).toBeNull()
    expect(memoriserIntentionPaiement(stockage, id, 5, 'especes', () => 'cle-2').cleIdempotence).toBe('cle-2')
  })

  it('sépare les intentions de deux factures', () => {
    const stockage = stockageMemoire()
    memoriserIntentionPaiement(stockage, id, 5, 'especes', () => 'cle-1')
    memoriserIntentionPaiement(stockage, autreId, 6, 'carte', () => 'cle-2')
    expect(lireIntentionPaiement(stockage, id).cleIdempotence).toBe('cle-1')
    expect(lireIntentionPaiement(stockage, autreId).cleIdempotence).toBe('cle-2')
  })

  it('refuse un état de stockage corrompu au lieu de générer une seconde clé', () => {
    const stockage = stockageMemoire()
    stockage.setItem('smartresto-intention-paiement:' + id, '{"montant":5}')
    expect(() => memoriserIntentionPaiement(stockage, id, 5, 'especes', () => 'cle-2')).toThrow()
  })

  it('n’autorise pas une nouvelle intention si la persistance échoue', () => {
    const stockage = { getItem: () => null, setItem: () => { throw new Error('Stockage indisponible') } }
    expect(() => memoriserIntentionPaiement(stockage, id, 5, 'carte', () => 'cle-1')).toThrow()
  })
})
