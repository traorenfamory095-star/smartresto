import { describe, it, expect } from 'vitest'
import {
  preparerIngredient, validerIngredient, unitesProposees, quantiteMouvement,
  variationMouvement, validerMouvement, filtrerMouvements, libelleMouvement,
} from '../../composables/useStock.js'
import { calculerDelta } from '../../../api/modules/stock/logique.js'

const FOURNISSEUR = '65000000aaaaaaaa00000001'
const ingredient = { nom: ' Riz ', unite: 'kg', stock: 4, seuilAlerte: 5, prixUnitaire: 1.5, fournisseurId: FOURNISSEUR }

describe('preparerIngredient', () => {
  it('garde l’identifiant du fournisseur en texte et n’envoie jamais le stock', () => {
    expect(preparerIngredient(ingredient)).toEqual({
      nom: 'Riz', unite: 'kg', seuilAlerte: 5, prixUnitaire: 1.5, fournisseurId: FOURNISSEUR,
    })
  })
})

describe('validerIngredient', () => {
  it('accepte un ingrédient complet', () => {
    expect(validerIngredient(ingredient, { avecStock: true })).toBe('')
  })
  it('exige un fournisseur, comme l’API', () => {
    expect(validerIngredient({ ...ingredient, fournisseurId: '' })).toContain('fournisseur')
  })
  it('refuse un nom trop court et un champ numérique vide', () => {
    expect(validerIngredient({ ...ingredient, nom: 'a' })).toContain('nom')
    expect(validerIngredient({ ...ingredient, prixUnitaire: '' })).toContain('prix')
  })
  it('ne contrôle le stock qu’à la création', () => {
    expect(validerIngredient({ ...ingredient, stock: -1 })).toBe('')
    expect(validerIngredient({ ...ingredient, stock: -1 }, { avecStock: true })).toContain('stock')
  })
})

describe('unitesProposees', () => {
  it('garde une unité existante hors liste, sans doubler les autres', () => {
    expect(unitesProposees('caisse').at(-1).valeur).toBe('caisse')
    expect(unitesProposees('kg').filter((u) => u.valeur === 'kg')).toHaveLength(1)
  })
})

describe('mouvements', () => {
  it('convertit un stock compté en écart signé', () => {
    expect(quantiteMouvement('ajustement', 8, 10)).toBe(-2)
    expect(quantiteMouvement('ajustement', 12, 10)).toBe(2)
    expect(quantiteMouvement('sortie', 3, 10)).toBe(3)
  })
  it('affiche la même variation que celle appliquée par l’API', () => {
    for (const [type, quantite] of [['entree', 5], ['sortie', 3], ['ajustement', -2], ['ajustement', 4]]) {
      expect(variationMouvement({ type, quantite })).toBe(calculerDelta(type, quantite))
    }
  })
  it('contrôle la saisie', () => {
    const m = { ingredientId: 'x', type: 'sortie', quantite: 3, motif: 'Cuisine' }
    expect(validerMouvement(m, 10)).toBe('')
    expect(validerMouvement({ ...m, quantite: 11 }, 10)).toContain('insuffisant')
    expect(validerMouvement({ ...m, quantite: 0 }, 10)).toContain('supérieure')
    expect(validerMouvement({ ...m, quantite: '' }, 10)).toContain('valide')
    expect(validerMouvement({ ...m, motif: ' ' }, 10)).toContain('motif')
    expect(validerMouvement({ ...m, type: 'ajustement', quantite: 10 }, 10)).toContain('identique')
    expect(validerMouvement({ ...m, type: 'ajustement', quantite: 0 }, 10)).toBe('')
  })
  it('nomme les types', () => {
    expect(libelleMouvement('entree')).toBe('Entrée')
  })
})

describe('filtrerMouvements', () => {
  const liste = [
    { id: 1, ingredientId: 'a', type: 'entree', date: '2026-10-12T10:00:00', motif: 'Stock initial' },
    { id: 2, ingredientId: 'b', type: 'sortie', date: '2026-10-15T23:30:00' },
    { id: 3, ingredientId: 'a', type: 'sortie', date: '2026-10-18T08:00:00', motif: 'Cuisine' },
  ]
  const ids = (filtres) => filtrerMouvements(liste, filtres).map((m) => m.id)

  it('garde tout sans filtre', () => expect(ids()).toEqual([1, 2, 3]))
  it('croise ingrédient et type', () => expect(ids({ ingredientId: 'a', type: 'sortie' })).toEqual([3]))
  it('inclut les deux jours de la période', () => expect(ids({ du: '2026-10-12', au: '2026-10-15' })).toEqual([1, 2]))
  it('cherche dans le motif, même absent', () => expect(ids({ motif: 'cuis' })).toEqual([3]))
})
