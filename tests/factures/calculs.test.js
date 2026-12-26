import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { calculerMontants } from '../../api/modules/factures/regles.js'

describe('Calcul des factures côté serveur', () => {
  it('calcule le total sans remise', () => {
    expect(calculerMontants([
      { prixUnitaire: 5, quantite: 2 },
      { prixUnitaire: 10, quantite: 1 }
    ])).toEqual({ sousTotal: 20, remise: 0, taxe: 3.2, total: 23.2 })
  })

  it('applique la taxe après la remise', () => {
    expect(calculerMontants([{ prixUnitaire: 15, quantite: 1 }], 10))
      .toEqual({ sousTotal: 15, remise: 1.5, taxe: 2.16, total: 15.66 })
  })

  it('accepte une remise de 100 %', () => {
    expect(calculerMontants([{ prixUnitaire: 15, quantite: 1 }], 100))
      .toEqual({ sousTotal: 15, remise: 15, taxe: 0, total: 0 })
  })

  it('arrondit le sous-total après avoir additionné les lignes', () => {
    expect(calculerMontants([
      { prixUnitaire: 1.005, quantite: 1 },
      { prixUnitaire: 0.005, quantite: 1 }
    ])).toEqual({ sousTotal: 1.01, remise: 0, taxe: 0.16, total: 1.17 })
  })

  it('arrondit un demi-centime vers le haut', () => {
    expect(calculerMontants([{ prixUnitaire: 1.005, quantite: 1 }]).sousTotal).toBe(1.01)
    expect(calculerMontants([{ prixUnitaire: 0.05, quantite: 1 }], 10).remise).toBe(0.01)
  })

  it.each([-1, 101, NaN, Infinity, null, '10'])('refuse la remise invalide %s', (valeur) => {
    expect(() => calculerMontants([{ prixUnitaire: 20, quantite: 1 }], valeur)).toThrow(RangeError)
  })

  it.each([
    [],
    [{ prixUnitaire: -1, quantite: 1 }],
    [{ prixUnitaire: 10, quantite: 0 }],
    [{ prixUnitaire: 10, quantite: 1.5 }],
    [{ prixUnitaire: Infinity, quantite: 1 }],
    [{ prixUnitaire: 10, quantite: '1' }]
  ].map(lignes => [lignes]))('refuse les lignes invalides', (lignes) => {
    expect(() => calculerMontants(lignes)).toThrow(RangeError)
  })

  it('reproduit les montants des 19 factures de départ', () => {
    const lire = nom => JSON.parse(readFileSync(new URL('../../db/' + nom + '.json', import.meta.url), 'utf8'))
    const lignes = lire('lignesCommande')
    const factures = lire('factures')

    for (const { commandeId, sousTotal, remise, taxe, total } of factures) {
      const pourcentage = remise === 0 ? 0 : 100 * remise / sousTotal
      expect(calculerMontants(lignes.filter(l => l.commandeId === commandeId), pourcentage))
        .toEqual({ sousTotal, remise, taxe, total })
    }
  })
})
