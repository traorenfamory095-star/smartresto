import { randomUUID } from 'node:crypto'
import mongoose from 'mongoose'
import jwt from 'jsonwebtoken'
import { config } from '../../api/config.js'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { creerApp } from '../../api/app.js'
import { Facture, CompteurFacture, Paiement } from '../../api/modules/factures/modele.js'
import { anneeFacturation } from '../../api/modules/factures/numerotation.js'

const activer = process.env.SMARTRESTO_TEST_MONGO === '1'
const nomBase = `smartresto_factures_test_${randomUUID().replaceAll('-', '')}`
const idAbsent = '000000000000000000000000'
let serveur
let api
let jeton
let jetonServeur
const ancienSecret = config.secretJwt
const ancienPort = config.port

const collection = nom => mongoose.connection.collection(nom)

async function ajouterCommande(statut = 'servie', lignes = [{ prixUnitaire: 15, quantite: 1 }]) {
  const commandeId = new mongoose.Types.ObjectId()
  // Données fictives, uniquement dans la base isolée des tests.
  await collection('commandes').insertOne({ _id: commandeId, statut })
  if (lignes.length) {
    await collection('lignesCommande').insertMany(lignes.map(ligne => ({
      commandeId, statutCuisine: 'prete', ...ligne
    })))
  }
  return String(commandeId)
}

async function appeler(methode, chemin, corps, options = {}) {
  const reponse = await fetch(api + chemin, {
    method: methode,
    headers: {
      'Content-Type': 'application/json',
      ...(options.sansJeton ? {} : { Authorization: 'Bearer ' + (options.jeton ?? jeton) }),
      ...(options.cle ? { 'Idempotency-Key': options.cle } : {})
    },
    ...(corps !== undefined && { body: JSON.stringify(corps) })
  })
  return { statut: reponse.status, entetes: reponse.headers, corps: await reponse.json() }
}

async function ajouterFacture(numero, total, statut = 'emise') {
  return Facture.create({
    commandeId: new mongoose.Types.ObjectId(),
    numero, sousTotal: total, remise: 0, taxe: 0, total, statut
  })
}

// Vrai middleware JWT : secret éphémère et employés fictifs, jamais le JWT_SECRET local.
describe.runIf(activer)('API Factures — Express et MongoDB réels', () => {
  beforeAll(async () => {
    await mongoose.connect('mongodb://127.0.0.1:27017', {
      dbName: nomBase, serverSelectionTimeoutMS: 5000
    })
    config.secretJwt = randomUUID() + randomUUID()
    const caissier = new mongoose.Types.ObjectId()
    const serveurId = new mongoose.Types.ObjectId()
    await collection('employes').insertMany([
      { _id: caissier, role: 'caissier', actif: true, email: 'caisse@test.invalid' },
      { _id: serveurId, role: 'serveur', actif: true, email: 'serveur@test.invalid' }
    ])
    jeton = jwt.sign({ sub: String(caissier) }, config.secretJwt, { expiresIn: '1h' })
    jetonServeur = jwt.sign({ sub: String(serveurId) }, config.secretJwt, { expiresIn: '1h' })
    const app = await creerApp()
    await Promise.all(mongoose.modelNames().map(nom => mongoose.model(nom).init()))
    serveur = await new Promise((resolve, reject) => {
      const instance = app.listen(0, '127.0.0.1', () => resolve(instance))
      instance.once('error', reject)
    })
    config.port = serveur.address().port
    api = `http://127.0.0.1:${config.port}`
  }, 20000)

  beforeEach(async () => {
    if (mongoose.connection.name !== nomBase) throw new Error('Base de test inattendue')
    await Promise.all([
      Paiement.deleteMany({}),
      Facture.deleteMany({}),
      CompteurFacture.deleteMany({}),
      collection('commandes').deleteMany({}),
      collection('lignesCommande').deleteMany({})
    ])
  })

  afterAll(async () => {
    try {
      if (serveur) await new Promise((resolve, reject) =>
        serveur.close(erreur => erreur ? reject(erreur) : resolve())
      )
      if (mongoose.connection.readyState === 1 && mongoose.connection.name === nomBase) {
        await mongoose.connection.dropDatabase()
      }
    } finally {
      await mongoose.disconnect()
      config.port = ancienPort
      config.secretJwt = ancienSecret
    }
  })

  it('charge automatiquement le module et répond avec une liste vide', async () => {
    expect((await appeler('GET', '/sante')).statut).toBe(200)
    const resultat = await appeler('GET', '/factures')
    expect(resultat.statut).toBe(200)
    expect(resultat.corps).toEqual([])
  })

  it('crée une facture et calcule le montant depuis les lignes, sans modifier la commande', async () => {
    const commandeId = await ajouterCommande()
    const debut = Date.now()
    const resultat = await appeler('POST', '/factures', { commandeId, remisePourcentage: 10 })
    expect(resultat.statut).toBe(201)
    const facture = resultat.corps
    expect(facture).toMatchObject({
      commandeId, sousTotal: 15, remise: 1.5, taxe: 2.16, total: 15.66, statut: 'emise'
    })
    expect(facture.id).toMatch(/^[0-9a-f]{24}$/)
    expect(facture.numero).toMatch(new RegExp('^F-' + anneeFacturation(new Date(facture.creeLe)) + '-[0-9]{4,}$'))
    expect(new Date(facture.creeLe).getTime()).toBeGreaterThanOrEqual(debut)
    expect(new Date(facture.creeLe).getTime()).toBeLessThanOrEqual(Date.now())
    expect(await Facture.countDocuments({})).toBe(1)
    const commande = await collection('commandes').findOne({ _id: new mongoose.Types.ObjectId(commandeId) })
    expect(commande.statut).toBe('servie')
    const detail = await appeler('GET', '/factures/' + facture.id)
    expect(detail.statut).toBe(200)
    expect(detail.corps).toEqual(facture)
  })

  it('initialise la remise à zéro lorsqu’elle est absente', async () => {
    const commandeId = await ajouterCommande()
    const resultat = await appeler('POST', '/factures', { commandeId })
    expect(resultat.statut).toBe(201)
    expect(resultat.corps).toMatchObject({ remise: 0, taxe: 2.4, total: 17.4 })
  })

  it('clôture une facture à zéro sans simuler de paiement', async () => {
    const commandeId = await ajouterCommande()
    const resultat = await appeler('POST', '/factures', { commandeId, remisePourcentage: 100 })
    expect(resultat.statut).toBe(201)
    expect(resultat.corps).toMatchObject({ remise: 15, taxe: 0, total: 0, statut: 'payee' })
    expect(await collection('paiements').countDocuments()).toBe(0)
  })

  it.each([
    { total: 1 }, { numero: 'F-2026-0001' }, { statut: 'payee' },
    { sousTotal: 1 }, { taxe: 0 }, { remise: 0 }, { creeLe: '2026-01-01' }
  ])('refuse un champ calculé ou imposé par le client %j', async champ => {
    const commandeId = await ajouterCommande()
    const resultat = await appeler('POST', '/factures', { commandeId, ...champ })
    expect(resultat.statut).toBe(400)
    expect(resultat.corps.details).toMatchObject(
      Object.fromEntries(Object.keys(champ).map(cle => [cle, 'non autorisé']))
    )
    expect(await Facture.countDocuments({})).toBe(0)
  })

  it.each([-1, 101, '10', null])('refuse une remise invalide %j', async remisePourcentage => {
    const commandeId = await ajouterCommande()
    const resultat = await appeler('POST', '/factures', { commandeId, remisePourcentage })
    expect(resultat.statut).toBe(400)
    expect(resultat.corps.details.remisePourcentage).toBeDefined()
  })

  it('refuse un identifiant absent ou mal formé', async () => {
    expect((await appeler('POST', '/factures', {})).statut).toBe(400)
    expect((await appeler('POST', '/factures', { commandeId: 1 })).statut).toBe(400)
    expect((await appeler('GET', '/factures/abc')).statut).toBe(400)
    expect((await appeler('GET', '/factures?commandeId=abc')).statut).toBe(400)
  })

  it('renvoie 404 pour une commande ou facture inexistante', async () => {
    expect((await appeler('POST', '/factures', { commandeId: idAbsent })).statut).toBe(404)
    expect((await appeler('GET', '/factures/' + idAbsent)).statut).toBe(404)
  })

  it.each(['en_attente', 'prete', 'payee', 'annulee'])('refuse une commande %s', async statut => {
    const commandeId = await ajouterCommande(statut)
    expect((await appeler('POST', '/factures', { commandeId })).statut).toBe(409)
  })

  it('refuse une commande vide ou contenant des lignes invalides', async () => {
    const vide = await ajouterCommande('servie', [])
    const invalide = await ajouterCommande('servie', [{ prixUnitaire: -1, quantite: 1 }])
    expect((await appeler('POST', '/factures', { commandeId: vide })).statut).toBe(409)
    expect((await appeler('POST', '/factures', { commandeId: invalide })).statut).toBe(409)
    expect(await Facture.countDocuments({})).toBe(0)
  })

  it('refuse une seconde facture pour la même commande', async () => {
    const commandeId = await ajouterCommande()
    expect((await appeler('POST', '/factures', { commandeId })).statut).toBe(201)
    expect((await appeler('POST', '/factures', { commandeId })).statut).toBe(409)
    expect(await Facture.countDocuments({})).toBe(1)
  })

  it('garantit l’unicité de la commande sous concurrence', async () => {
    const commandeId = await ajouterCommande()
    const resultats = await Promise.all([
      appeler('POST', '/factures', { commandeId }),
      appeler('POST', '/factures', { commandeId })
    ])
    expect(resultats.map(r => r.statut).sort()).toEqual([201, 409])
    expect(await Facture.countDocuments({})).toBe(1)
  })

  it('crée plusieurs factures simultanées avec des numéros uniques', async () => {
    const commandes = await Promise.all(Array.from({ length: 8 }, () => ajouterCommande()))
    const resultats = await Promise.all(commandes.map(commandeId =>
      appeler('POST', '/factures', { commandeId })
    ))
    expect(resultats.every(r => r.statut === 201)).toBe(true)
    expect(new Set(resultats.map(r => r.corps.numero)).size).toBe(8)
    expect(await Facture.countDocuments({})).toBe(8)
  })

  it('filtre, recherche, trie et pagine en conservant le total X-Total-Count', async () => {
    const a = await ajouterFacture('F-2026-0011', 10)
    const b = await ajouterFacture('F-2026-0012', 30)
    await ajouterFacture('F-2026-0001', 20, 'payee')
    const resultat = await appeler('GET', '/factures?statut=emise&q=F-2026-001&_sort=total&_order=desc&_limit=1&_page=1')
    expect(resultat.statut).toBe(200)
    expect(resultat.entetes.get('X-Total-Count')).toBe('2')
    expect(resultat.corps).toHaveLength(1)
    expect(resultat.corps[0].id).toBe(String(b._id))
    const filtre = await appeler('GET', '/factures?commandeId=' + a.commandeId)
    expect(filtre.corps.map(f => f.id)).toEqual([String(a._id)])
    const numero = await appeler('GET', '/factures?numero=F-2026-0012')
    expect(numero.corps.map(f => f.id)).toEqual([String(b._id)])
  })

  it('refuse les filtres et tris inconnus et neutralise les caractères regex', async () => {
    await ajouterFacture('F-2026-0011', 10)
    expect((await appeler('GET', '/factures?inconnu=1')).statut).toBe(400)
    expect((await appeler('GET', '/factures?_sort=inconnu')).statut).toBe(400)
    expect((await appeler('GET', '/factures?statut%5B%24ne%5D=payee')).statut).toBe(400)
    expect((await appeler('GET', '/factures?q=.')).corps).toEqual([])
  })

  it('ne renvoie que les champs publics de la facture', async () => {
    const facture = await ajouterFacture('F-2026-0011', 10)
    await collection('factures').updateOne({ _id: facture._id }, { $set: { technique: 'interne' } })
    const resultat = await appeler('GET', '/factures/' + facture._id)
    expect(Object.keys(resultat.corps).sort()).toEqual([
      'id', 'commandeId', 'numero', 'sousTotal', 'remise', 'taxe', 'total', 'statut', 'creeLe',
      'montantPaye', 'resteAPayer', 'clotureEnAttente'
    ].sort())
  })
  it('protège les routes par authentification et rôle réel', async () => {
    expect((await appeler('GET', '/factures', undefined, { sansJeton: true })).statut).toBe(401)
    expect((await appeler('GET', '/factures', undefined, { jeton: 'invalide' })).statut).toBe(401)
    expect((await appeler('GET', '/factures', undefined, { jeton: jetonServeur })).statut).toBe(403)
    expect((await appeler('POST', '/paiements', {}, { jeton: jetonServeur })).statut).toBe(403)
    expect((await appeler('GET', '/paiements')).statut).toBe(200)
  })

  async function facturer(statut = 'servie') {
    const commandeId = await ajouterCommande(statut)
    const creee = await appeler('POST', '/factures', { commandeId })
    expect(creee.statut).toBe(201)
    return { factureId: creee.corps.id, commandeId, total: creee.corps.total }
  }

  function payer(factureId, montant, cle = randomUUID(), mode = 'especes') {
    return appeler('POST', '/paiements', { factureId, montant, mode }, { cle })
  }

  it('enregistre des paiements partiels et clôture la commande et la facture au solde', async () => {
    const { factureId, commandeId } = await facturer()
    expect((await payer(factureId, 10)).statut).toBe(201)
    let detail = await appeler('GET', '/factures/' + factureId)
    expect(detail.corps).toMatchObject({ statut: 'emise', montantPaye: 10, resteAPayer: 7.4 })
    expect((await payer(factureId, 7.4, randomUUID(), 'mobile_money')).statut).toBe(201)
    detail = await appeler('GET', '/factures/' + factureId)
    expect(detail.corps).toMatchObject({ statut: 'payee', montantPaye: 17.4, resteAPayer: 0, clotureEnAttente: false })
    const commande = await collection('commandes').findOne({ _id: new mongoose.Types.ObjectId(commandeId) })
    expect(commande.statut).toBe('payee')
    expect((await appeler('GET', '/paiements?factureId=' + factureId)).corps).toHaveLength(2)
  })

  it('refuse le dépassement du solde et les paiements sur facture payée', async () => {
    const { factureId, total } = await facturer()
    expect((await payer(factureId, total + 1)).statut).toBe(409)
    expect(await Paiement.countDocuments()).toBe(0)
    expect((await payer(factureId, total)).statut).toBe(201)
    expect((await payer(factureId, 1)).statut).toBe(409)
    expect(await Paiement.countDocuments()).toBe(1)
  })

  it('refuse une clé absente, un montant invalide ou un mode inconnu', async () => {
    const { factureId } = await facturer()
    expect((await appeler('POST', '/paiements', { factureId, montant: 1, mode: 'especes' })).statut).toBe(400)
    for (const montant of [0, -1, '1', 1.001, null]) {
      expect((await payer(factureId, montant)).statut).toBe(400)
    }
    expect((await payer(factureId, 1, randomUUID(), 'autre')).statut).toBe(400)
    expect(await Paiement.countDocuments()).toBe(0)
  })

  it('rejoue la même clé sans doublon et refuse un contenu divergent', async () => {
    const { factureId } = await facturer()
    const cle = randomUUID()
    const premier = await payer(factureId, 5, cle)
    const repetition = await payer(factureId, 5, cle)
    expect(premier.statut).toBe(201)
    expect(repetition.statut).toBe(200)
    expect(repetition.corps.id).toBe(premier.corps.id)
    expect((await payer(factureId, 6, cle)).statut).toBe(409)
    expect(await Paiement.countDocuments()).toBe(1)
  })

  it('accepte la clé dans le corps pour le client useApi et ne l’expose pas', async () => {
    const { factureId } = await facturer()
    const cree = await appeler('POST', '/paiements', {
      factureId, montant: 2, mode: 'carte', cleIdempotence: randomUUID()
    })
    expect(cree.statut).toBe(201)
    expect(cree.corps.cleIdempotence).toBeUndefined()
  })

  it('protège contre deux paiements simultanés dépassant le solde', async () => {
    const { factureId } = await facturer()
    const resultats = await Promise.all([payer(factureId, 12), payer(factureId, 10)])
    expect(resultats.map(r => r.statut).sort()).toEqual([201, 409])
    expect(await Paiement.countDocuments()).toBe(1)
    const detail = await appeler('GET', '/factures/' + factureId)
    expect(detail.corps.montantPaye).toBeLessThan(17.4)
  })

  it('conserve un règlement enregistré quand la clôture échoue puis reprend sans doublon', async () => {
    const { factureId, commandeId, total } = await facturer()
    const id = new mongoose.Types.ObjectId(commandeId)
    await collection('commandes').updateOne({ _id: id }, { $set: { statut: 'annulee' } })
    const cle = randomUUID()
    const echec = await payer(factureId, total, cle)
    expect(echec.statut).toBe(409)
    expect(echec.corps.details.paiementEnregistre).toBe(true)
    expect(await Paiement.countDocuments()).toBe(1)
    const avant = await appeler('GET', '/factures/' + factureId)
    expect(avant.corps).toMatchObject({ statut: 'emise', resteAPayer: 0, clotureEnAttente: true })
    await collection('commandes').updateOne({ _id: id }, { $set: { statut: 'servie' } })
    const reprise = await appeler('PATCH', '/factures/' + factureId + '/cloturer', {})
    expect(reprise.statut).toBe(200)
    expect(reprise.corps.statut).toBe('payee')
    expect((await payer(factureId, total, cle)).statut).toBe(200)
    expect(await Paiement.countDocuments()).toBe(1)
  })

  it('refuse de clôturer une facture non intégralement réglée', async () => {
    const { factureId } = await facturer()
    expect((await appeler('PATCH', '/factures/' + factureId + '/cloturer', {})).statut).toBe(409)
  })

  it('reprend un verrou persistant quand son paiement est déjà retrouvé', async () => {
    const { factureId } = await facturer()
    const id = new mongoose.Types.ObjectId(factureId)
    const cle = randomUUID()
    const paiementId = new mongoose.Types.ObjectId()
    const date = new Date()
    await Facture.updateOne({ _id: id }, { $set: { operationPaiement: {
      paiementId, cleIdempotence: cle, montant: 5, mode: 'especes', date
    } } })
    await Paiement.create({ _id: paiementId, factureId: id, cleIdempotence: cle, montant: 5, mode: 'especes', date })
    expect((await payer(factureId, 5, cle)).statut).toBe(200)
    expect((await Facture.findById(id)).operationPaiement).toBeUndefined()
    expect(await Paiement.countDocuments()).toBe(1)
  })

  it('ne libère jamais automatiquement une intention sans paiement confirmé', async () => {
    const { factureId } = await facturer()
    const id = new mongoose.Types.ObjectId(factureId)
    const cle = randomUUID()
    await Facture.updateOne({ _id: id }, { $set: { operationPaiement: {
      paiementId: new mongoose.Types.ObjectId(), cleIdempotence: cle,
      montant: 5, mode: 'especes', date: new Date()
    } } })
    expect((await payer(factureId, 5, cle)).statut).toBe(409)
    expect((await Facture.findById(id)).operationPaiement).toBeDefined()
    expect(await Paiement.countDocuments()).toBe(0)
  })

})
