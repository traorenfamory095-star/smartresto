import { describe, expect, it } from 'vitest'
import { validerPlat } from '../composables/usePlats.js'

describe('plats : validation du formulaire', () => {
  it('refuse un plat sans nom ou catégorie', () => {
    expect(validerPlat({
      nom: ' ',
      categorieId: null,
      prix: 5,
      tempsPreparationMin: 10
    })).toMatchObject({
      nom: expect.any(String),
      categorieId: expect.any(String)
    })
  })

  it('accepte un plat valide', () => {
    expect(validerPlat({
      nom: 'Poulet braisé',
      categorieId: '6500000014f2c4a000000002',
      prix: 9.5,
      tempsPreparationMin: 25,
      disponible: true
    })).toEqual({})
  })
})
