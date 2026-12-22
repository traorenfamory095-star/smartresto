import { describe, expect, it } from 'vitest'
import { validerEmploye, rolesAttribuables, erreursChampsApi, messageErreurApi } from '../../composables/usePersonnel.js'

const valide = { nom: 'Esther Kavira', email: 'esther@smartresto.cd', role: 'caissier', motDePasse: 'caisse2026' }

describe('validerEmploye', () => {
  it('accepte un employé valide', () => {
    expect(validerEmploye(valide, { motDePasseRequis: true })).toEqual({})
  })
  it('refuse une adresse e-mail invalide', () => {
    expect(validerEmploye({ ...valide, email: 'esther' }).email).toBeDefined()
  })
  it('exige le mot de passe à la création mais pas à la modification', () => {
    const sansMdp = { ...valide, motDePasse: '' }
    expect(validerEmploye(sansMdp, { motDePasseRequis: true }).motDePasse).toBeDefined()
    expect(validerEmploye(sansMdp).motDePasse).toBeUndefined()
  })
  it('refuse un rôle inconnu et un mot de passe trop court', () => {
    const erreurs = validerEmploye({ ...valide, role: 'chef', motDePasse: '12' })
    expect(erreurs.role).toBeDefined()
    expect(erreurs.motDePasse).toBeDefined()
  })
})

describe('rolesAttribuables', () => {
  it('un gérant ne peut pas attribuer le rôle admin', () => {
    expect(rolesAttribuables('gerant').some((r) => r.valeur === 'admin')).toBe(false)
  })
  it('un administrateur peut attribuer tous les rôles', () => {
    expect(rolesAttribuables('admin')).toHaveLength(5)
  })
})

describe('erreurs du serveur', () => {
  const erreurServeur = { message: 'Données invalides', cause: { data: { details: { email: 'adresse e-mail invalide' } } } }
  it('lit les erreurs par champ', () => {
    expect(erreursChampsApi(erreurServeur)).toEqual({ email: 'adresse e-mail invalide' })
  })
  it('renvoie un objet vide sans détails', () => {
    expect(erreursChampsApi(new Error('boom'))).toEqual({})
  })
  it('construit un message lisible', () => {
    expect(messageErreurApi(erreurServeur)).toBe('E-mail : adresse e-mail invalide')
    expect(messageErreurApi(new Error('Serveur injoignable'))).toBe('Serveur injoignable')
  })
})