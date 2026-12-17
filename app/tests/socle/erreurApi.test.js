import { describe, it, expect } from 'vitest'
import { creerErreurApi } from '../../utils/erreurApi.js'

describe('creerErreurApi', () => {
  it('signale un serveur injoignable (aucun code HTTP)', () => {
    const erreur = creerErreurApi(new Error('fetch failed'))
    expect(erreur.statut).toBeNull()
    expect(erreur.message).toContain('npm run api')
  })

  it('traduit un 404', () => {
    const erreur = creerErreurApi({ statusCode: 404 })
    expect(erreur.statut).toBe(404)
    expect(erreur.message).toBe('Élément introuvable.')
  })

  it('traduit une erreur du serveur', () => {
    expect(creerErreurApi({ statusCode: 500 }).message).toContain('serveur')
  })

  it('mentionne le code des autres refus', () => {
    expect(creerErreurApi({ statusCode: 400 }).message).toContain('400')
  })

  it('affiche le message de l’API pour un refus 4xx', () => {
    const erreur = creerErreurApi({ statusCode: 409, data: { message: 'Transition interdite : en_attente vers payee', details: {} } })
    expect(erreur.statut).toBe(409)
    expect(erreur.message).toBe('Transition interdite : en_attente vers payee')
  })

  it('garde le message générique pour une erreur 500, même si l’API en envoie un', () => {
    expect(creerErreurApi({ statusCode: 500, data: { message: 'stack interne' } }).message).toContain('serveur')
  })

  it('renvoie toujours une Error qui garde la cause', () => {
    const origine = { statusCode: 404 }
    const erreur = creerErreurApi(origine)
    expect(erreur).toBeInstanceOf(Error)
    expect(erreur.cause).toBe(origine)
  })
})
