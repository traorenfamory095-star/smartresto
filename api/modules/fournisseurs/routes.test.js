import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import express from 'express'

const mocks = vi.hoisted(() => ({
  ingredientFindOne: vi.fn(),
  fournisseurExists: vi.fn(),
  approvisionnementFindById: vi.fn(),
  appelApi: vi.fn()
}))

vi.mock('mongoose', () => ({
  default: {
    connection: {
      collection: () => ({ findOne: mocks.ingredientFindOne })
    }
  }
}))

vi.mock('./modele.js', () => ({
  Fournisseur: { exists: mocks.fournisseurExists },
  Approvisionnement: { findById: mocks.approvisionnementFindById }
}))

vi.mock('../../socle/ids.js', () => ({ verifierId: (valeur) => valeur }))
vi.mock('../../socle/filtres.js', () => ({ lister: vi.fn() }))
vi.mock('../../socle/droits.js', () => ({
  exigerConnexion: (_req, _res, suivant) => suivant(),
  exigerRole: () => (_req, _res, suivant) => suivant()
}))
vi.mock('../../socle/appelInterne.js', () => ({ appelApi: mocks.appelApi }))

const { default: routeur } = await import('./routes.js')

let serveur
let approvisionnement

async function requeter(methode, chemin, corps) {
  const app = express()
  app.use(express.json())
  app.use(routeur)
  app.use((erreur, _req, res, _suivant) => {
    res.status(erreur.statut ?? 500).json({ message: erreur.message })
  })

  serveur = await new Promise((resolve) => {
    const instance = app.listen(0, '127.0.0.1', () => resolve(instance))
  })

  const adresse = serveur.address()
  return fetch(`http://127.0.0.1:${adresse.port}${chemin}`, {
    method: methode,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(corps)
  })
}

beforeEach(() => {
  vi.clearAllMocks()
  approvisionnement = {
    _id: 'appro-id',
    fournisseurId: 'fournisseur-actuel',
    statut: 'commande',
    lignes: [{ ingredientId: 'ingredient-id', quantite: 2, prixUnitaire: 3 }],
    set: vi.fn(),
    save: vi.fn(async () => approvisionnement)
  }
  mocks.approvisionnementFindById.mockResolvedValue(approvisionnement)
  mocks.fournisseurExists.mockResolvedValue(true)
  mocks.ingredientFindOne.mockResolvedValue({
    _id: 'ingredient-id',
    fournisseurId: 'fournisseur-actuel'
  })
})

afterEach(async () => {
  if (serveur) {
    await new Promise((resolve, reject) => {
      serveur.close((erreur) => erreur ? reject(erreur) : resolve())
    })
    serveur = undefined
  }
})

describe('API fournisseurs : changement de fournisseur d’un approvisionnement', () => {
  it.each(['PUT', 'PATCH'])('refuse %s si les lignes appartiennent à un autre fournisseur', async (methode) => {
    const reponse = await requeter(methode, '/approvisionnements/appro-id', {
      fournisseurId: 'nouveau-fournisseur'
    })

    expect(reponse.status).toBe(400)
    expect(await reponse.json()).toEqual({
      message: 'Cet ingredient n appartient pas au fournisseur'
    })
    expect(approvisionnement.set).not.toHaveBeenCalled()
    expect(approvisionnement.save).not.toHaveBeenCalled()
  })

  it('accepte le changement lorsque chaque ligne est bien fournie par le nouveau fournisseur', async () => {
    mocks.ingredientFindOne.mockResolvedValue({
      _id: 'ingredient-id',
      fournisseurId: 'nouveau-fournisseur'
    })

    const reponse = await requeter('PATCH', '/approvisionnements/appro-id', {
      fournisseurId: 'nouveau-fournisseur'
    })

    expect(reponse.status).toBe(200)
    expect(approvisionnement.set).toHaveBeenCalledWith({
      fournisseurId: 'nouveau-fournisseur'
    })
    expect(approvisionnement.save).toHaveBeenCalledOnce()
  })
})
