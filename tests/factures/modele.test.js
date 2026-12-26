import { describe, expect, it } from 'vitest'
import { Facture, CompteurFacture } from '../../api/modules/factures/modele.js'

const donnees = {
  commandeId: '650000000000000000000001',
  numero: 'F-2026-0020',
  sousTotal: 15,
  remise: 1.5,
  taxe: 2.16,
  total: 15.66
}

describe('Modèles Facture et CompteurFacture', () => {
  it('valide une facture et applique les valeurs par défaut', async () => {
    const facture = new Facture(donnees)
    await expect(facture.validate()).resolves.toBeUndefined()
    expect(facture.statut).toBe('emise')
    expect(facture.creeLe).toBeInstanceOf(Date)
    expect(Facture.collection.name).toBe('factures')
  })

  it.each([
    { commandeId: 'invalide' },
    { numero: 'invalide' },
    { taxe: -1 },
    { total: Infinity },
    { statut: 'inconnu' }
  ])('refuse les données non conformes %j', async (changement) => {
    await expect(new Facture({ ...donnees, ...changement }).validate())
      .rejects.toThrow()
  })

  it('déclare les deux index uniques', () => {
    const index = Facture.schema.indexes()
    expect(index.some(([champs, options]) => champs.numero === 1 && options.unique)).toBe(true)
    expect(index.some(([champs, options]) => champs.commandeId === 1 && options.unique)).toBe(true)
  })

  it('valide le compteur annuel', async () => {
    const compteur = new CompteurFacture({ _id: 'factures:2026', sequence: 19 })
    await expect(compteur.validate()).resolves.toBeUndefined()
    expect(CompteurFacture.collection.name).toBe('compteursFactures')
    await expect(new CompteurFacture({ _id: 'factures:2026', sequence: 1.5 }).validate())
      .rejects.toThrow()
  })
})
