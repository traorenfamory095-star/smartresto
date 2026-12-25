import { describe, expect, it } from 'vitest'
import { debutDuJour, intervalle, aujourdhuiGoma } from '../../../api/modules/rapports/periodes.js'

describe('périodes à l\'heure de Goma', () => {
  it('le 19 octobre commence le 18 à 22 h UTC', () => {
    expect(debutDuJour('2026-10-19').toISOString()).toBe('2026-10-18T22:00:00.000Z')
  })
  it('au est inclus jusqu\'à minuit', () => {
    const { fin } = intervalle('2026-10-12', '2026-10-20')
    expect(fin.toISOString()).toBe('2026-10-20T22:00:00.000Z')
  })
  it('refuse une période à l\'envers', () => {
    expect(() => intervalle('2026-10-20', '2026-10-12')).toThrow()
  })
  it('à 23 h UTC, on est déjà le lendemain à Goma', () => {
    expect(aujourdhuiGoma(new Date('2026-12-19T23:00:00Z'))).toBe('2026-12-20')
  })
})