import { describe, it, expect } from 'vitest'
import { themeValide, autreTheme } from '../../utils/theme.js'

describe('thème', () => {
  it('garde un thème connu', () => {
    expect(themeValide('light')).toBe('light')
    expect(themeValide('dark')).toBe('dark')
  })
  it('revient au sombre si la valeur est absente ou inconnue', () => {
    expect(themeValide(undefined)).toBe('dark')
    expect(themeValide(null)).toBe('dark')
    expect(themeValide('rose')).toBe('dark')
  })
  it("passe d'un thème à l'autre", () => {
    expect(autreTheme('dark')).toBe('light')
    expect(autreTheme('light')).toBe('dark')
    expect(autreTheme(undefined)).toBe('light')
  })
})
