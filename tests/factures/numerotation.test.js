import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import {
  anneeFacturation,
  formaterNumeroFacture,
  plusGrandeSequence
} from '../../api/modules/factures/numerotation.js'

describe('Numérotation des factures', () => {
  it('change d’année à minuit à Goma, et non à minuit UTC', () => {
    expect(anneeFacturation(new Date('2026-12-31T21:59:59Z'))).toBe(2026)
    expect(anneeFacturation(new Date('2026-12-31T22:00:00Z'))).toBe(2027)
  })

  it('formate les numéros avec au moins quatre chiffres', () => {
    expect(formaterNumeroFacture(2026, 1)).toBe('F-2026-0001')
    expect(formaterNumeroFacture(2026, 20)).toBe('F-2026-0020')
    expect(formaterNumeroFacture(2026, 10000)).toBe('F-2026-10000')
  })

  it('trouve la plus grande séquence indépendamment de l’ordre et des trous', () => {
    const factures = [
      { numero: 'F-2026-0019' },
      { numero: 'F-2026-0001' },
      { numero: 'F-2027-0500' },
      { numero: 'F-2026-0005' }
    ]
    expect(plusGrandeSequence(factures, 2026)).toBe(19)
    expect(plusGrandeSequence(factures, 2027)).toBe(500)
    expect(plusGrandeSequence(factures, 2025)).toBe(0)
  })

  it('compare numériquement les suffixes au-delà de 9999', () => {
    expect(plusGrandeSequence([
      { numero: 'F-2026-9999' },
      { numero: 'F-2026-10000' }
    ], 2026)).toBe(10000)
  })

  it('préserve les 19 numéros historiques connus', () => {
    const factures = JSON.parse(readFileSync(
      new URL('../../db/factures.json', import.meta.url), 'utf8'
    ))
    expect(plusGrandeSequence(factures, 2026)).toBe(19)
  })

  it('refuse les numéros historiques mal formés pour l’année concernée', () => {
    expect(() => plusGrandeSequence([{ numero: 'F-2026-ABCD' }], 2026)).toThrow()
    expect(() => plusGrandeSequence([{ numero: 'F-2026-0000' }], 2026)).toThrow()
    expect(() => plusGrandeSequence([{ numero: 'F-2026-9007199254740992' }], 2026)).toThrow()
  })

  it('refuse une date, une année et une séquence invalides', () => {
    expect(() => anneeFacturation(new Date('invalide'))).toThrow()
    expect(() => formaterNumeroFacture(999, 1)).toThrow()
    expect(() => formaterNumeroFacture(2026, 0)).toThrow()
    expect(() => formaterNumeroFacture(2026, NaN)).toThrow()
  })
})
