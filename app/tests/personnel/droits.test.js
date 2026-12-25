import { describe, expect, it } from 'vitest'
import { roleAutorise } from '../../../api/socle/droits.js'

describe('roleAutorise', () => {
  it('refuse un serveur sur une route de gérant', () => {
    expect(roleAutorise('serveur', ['gerant'])).toBe(false)
  })
  it("laisse passer l'administrateur partout", () => {
    expect(roleAutorise('admin', ['cuisinier'])).toBe(true)
  })
  it('laisse passer un rôle listé', () => {
    expect(roleAutorise('cuisinier', ['cuisinier', 'gerant'])).toBe(true)
  })
})