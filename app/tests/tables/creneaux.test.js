import { describe, expect, it } from 'vitest'
import {
  DUREE_CRENEAU_MIN,
  aujourdhuiGoma,
  enMinutes,
  seChevauchent,
  transitionPermise
} from '../../../api/modules/tables/regles.js'

describe('enMinutes', () => {
  it('convertit HH:MM en minutes depuis minuit', () => {
    expect(enMinutes('00:00')).toBe(0)
    expect(enMinutes('19:30')).toBe(1170)
    expect(enMinutes('23:59')).toBe(1439)
  })
})

describe('créneau de 2 heures', () => {
  it('dure 120 minutes', () => {
    expect(DUREE_CRENEAU_MIN).toBe(120)
  })
  it('19:30 et 21:00 se chevauchent (90 min d\'écart)', () => {
    expect(seChevauchent('19:30', '21:00')).toBe(true)
  })
  it('19:30 et 21:30 ne se chevauchent pas (la première est finie)', () => {
    expect(seChevauchent('19:30', '21:30')).toBe(false)
  })
  it('le sens de la comparaison ne compte pas', () => {
    expect(seChevauchent('21:00', '19:30')).toBe(true)
    expect(seChevauchent('21:30', '19:30')).toBe(false)
  })
  it('la même heure est toujours un conflit', () => {
    expect(seChevauchent('20:00', '20:00')).toBe(true)
  })
})

describe('aujourdhuiGoma', () => {
  it('ajoute 2 heures à l\'heure UTC', () => {
    expect(aujourdhuiGoma(new Date('2026-12-20T10:00:00Z'))).toBe('2026-12-20')
  })
  it('passe au lendemain à 22 h UTC (minuit à Goma)', () => {
    expect(aujourdhuiGoma(new Date('2026-12-20T21:59:00Z'))).toBe('2026-12-20')
    expect(aujourdhuiGoma(new Date('2026-12-20T22:00:00Z'))).toBe('2026-12-21')
  })
  it('se compare comme un texte dans l\'ordre chronologique', () => {
    expect('2026-10-22' < aujourdhuiGoma(new Date('2026-12-20T10:00:00Z'))).toBe(true)
    expect('2026-12-24' < aujourdhuiGoma(new Date('2026-12-20T10:00:00Z'))).toBe(false)
  })
})

describe('statut d\'une réservation', () => {
  it('une réservation confirmée peut être annulée ou terminée', () => {
    expect(transitionPermise('confirmee', 'annulee')).toBe(true)
    expect(transitionPermise('confirmee', 'terminee')).toBe(true)
  })
  it('garder le même statut est permis', () => {
    expect(transitionPermise('confirmee', 'confirmee')).toBe(true)
  })
  it('une réservation close ne revient pas en arrière', () => {
    expect(transitionPermise('annulee', 'confirmee')).toBe(false)
    expect(transitionPermise('terminee', 'confirmee')).toBe(false)
    expect(transitionPermise('annulee', 'terminee')).toBe(false)
  })
})
