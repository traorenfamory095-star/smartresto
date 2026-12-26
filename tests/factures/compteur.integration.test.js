import { randomUUID } from 'node:crypto'
import mongoose from 'mongoose'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { allouerNumeroFacture } from '../../api/modules/factures/compteur.js'
import { Facture, CompteurFacture } from '../../api/modules/factures/modele.js'

// Tests opt-in : uniquement sur un MongoDB local, dans une base unique et isolée.
// Ne lit pas .env et n'utilise jamais la base smartresto.
const activer = process.env.SMARTRESTO_TEST_MONGO === '1'
const nomBase = `smartresto_factures_test_${randomUUID().replaceAll('-', '')}`
const date2026 = new Date('2026-12-26T10:00:00Z')

async function insererFacture(numero) {
  await Facture.create({
    commandeId: new mongoose.Types.ObjectId(),
    numero,
    sousTotal: 10,
    remise: 0,
    taxe: 1.6,
    total: 11.6,
    creeLe: date2026
  })
}

describe.runIf(activer)('Compteur atomique sur MongoDB réel', () => {
  beforeAll(async () => {
    await mongoose.connect('mongodb://127.0.0.1:27017', {
      dbName: nomBase,
      serverSelectionTimeoutMS: 5000
    })
    await Facture.init()
    await CompteurFacture.init()
  }, 15000)

  beforeEach(async () => {
    // Sécurité : aucune suppression en dehors de la base créée pour ces tests.
    if (mongoose.connection.name !== nomBase) throw new Error('Base de test inattendue')
    await Facture.deleteMany({})
    await CompteurFacture.deleteMany({})
  })

  afterAll(async () => {
    try {
      if (mongoose.connection.readyState === 1 &&
          mongoose.connection.name === nomBase) {
        await mongoose.connection.dropDatabase()
      }
    } finally {
      await mongoose.disconnect()
    }
  })

  it('réserve les 19 numéros historiques même avant leur import', async () => {
    expect(await allouerNumeroFacture(date2026)).toBe('F-2026-0020')
    expect(await allouerNumeroFacture(date2026)).toBe('F-2026-0021')
  })

  it('rattrape un compteur en retard sur les factures de la base', async () => {
    await CompteurFacture.create({ _id: 'factures:2026', sequence: 3 })
    await insererFacture('F-2026-9999')
    await insererFacture('F-2026-10000')
    expect(await allouerNumeroFacture(date2026)).toBe('F-2026-10001')
  })

  it('ne fait jamais redescendre le compteur après suppression des factures', async () => {
    await CompteurFacture.create({ _id: 'factures:2026', sequence: 50 })
    await insererFacture('F-2026-0040')
    expect(await allouerNumeroFacture(date2026)).toBe('F-2026-0051')
    await Facture.deleteMany({})
    expect(await allouerNumeroFacture(date2026)).toBe('F-2026-0052')
  })

  it('utilise un compteur différent à minuit à Goma', async () => {
    expect(await allouerNumeroFacture(new Date('2026-12-31T21:59:59Z')))
      .toBe('F-2026-0020')
    expect(await allouerNumeroFacture(new Date('2026-12-31T22:00:00Z')))
      .toBe('F-2027-0001')
  })

  it('alloue 20 numéros différents sous concurrence, compteur initialement absent', async () => {
    const numeros = await Promise.all(
      Array.from({ length: 20 }, () => allouerNumeroFacture(date2026))
    )
    expect(new Set(numeros).size).toBe(20)
    const sequences = numeros.map(numero => Number(numero.split('-').at(-1)))
      .sort((a, b) => a - b)
    expect(sequences).toEqual(Array.from({ length: 20 }, (_, i) => i + 20))
    const compteur = await CompteurFacture.findById('factures:2026')
    expect(compteur.sequence).toBe(39)
  })

  it('ne dépasse pas la plus grande séquence entière sûre', async () => {
    await CompteurFacture.create({
      _id: 'factures:2026', sequence: Number.MAX_SAFE_INTEGER
    })
    await expect(allouerNumeroFacture(date2026)).rejects.toThrow()
    expect((await CompteurFacture.findById('factures:2026')).sequence)
      .toBe(Number.MAX_SAFE_INTEGER)
  })

  it('vérifie les deux index uniques réellement créés par MongoDB', async () => {
    const indexes = await Facture.collection.listIndexes().toArray()
    expect(indexes.some(i => i.key.numero === 1 && i.unique)).toBe(true)
    expect(indexes.some(i => i.key.commandeId === 1 && i.unique)).toBe(true)
  })
})
