import { Router } from 'express'
import mongoose from 'mongoose'
import bcrypt from 'bcryptjs'
import jwt from 'jsonwebtoken'
import { config } from '../../config.js'
import { ErreurApi } from '../../socle/erreurs.js'
import { verifierId } from '../../socle/ids.js'
import { champsAutorises } from '../../socle/corps.js'
import { lister } from '../../socle/filtres.js'
import { exigerConnexion, exigerRole } from '../../socle/droits.js'
import { Employe } from './modele.js'

const routeur = Router()
const gestion = exigerRole('gerant', 'admin')
const HUIT_HEURES = '8h'
const CHAMPS = ['nom', 'email', 'role', 'actif']

async function trouverEmploye(id) {
  const employe = await Employe.findById(verifierId(id))
  if (!employe) throw new ErreurApi(404, 'Employé introuvable')
  return employe
}

function verifierMotDePasse(motDePasse) {
  if (typeof motDePasse !== 'string' || motDePasse.length < 4 || motDePasse.length > 72) {
    throw new ErreurApi(400, 'Données invalides', { motDePasse: 'entre 4 et 72 caractères' })
  }
}

// Un gérant ne peut ni créer un administrateur, ni promouvoir quelqu'un administrateur.
function verifierRoleAttribuable(req, role) {
  if (role === 'admin' && req.utilisateur.role !== 'admin') {
    throw new ErreurApi(403, 'Seul un administrateur peut attribuer le rôle admin')
  }
}

// AJOUT : un gérant ne peut pas modifier un administrateur existant
// (sinon il pourrait lui changer le mot de passe et se connecter à sa place).
function verifierCible(req, employe) {
  if (employe.role === 'admin' && req.utilisateur.role !== 'admin') {
    throw new ErreurApi(403, 'Seul un administrateur peut modifier un administrateur')
  }
}

routeur.post('/auth/connexion', async (req, res) => {
  const { email, motDePasse } = champsAutorises(req.body, ['email', 'motDePasse'])
  if (typeof email !== 'string' || typeof motDePasse !== 'string' || !email || !motDePasse) {
    throw new ErreurApi(400, 'Saisissez votre e-mail et votre mot de passe')
  }
  if (!config.secretJwt) {
    throw new ErreurApi(500, 'JWT_SECRET manque dans le fichier .env du serveur')
  }
  const employe = await Employe.findOne({ email: email.trim().toLowerCase() }).select('+motDePasse')
  if (!employe || !await bcrypt.compare(motDePasse, employe.motDePasse)) {
    throw new ErreurApi(401, 'E-mail ou mot de passe incorrect')
  }
  if (!employe.actif) throw new ErreurApi(403, 'Ce compte est désactivé. Adressez-vous au gérant.')

  const jeton = jwt.sign({ sub: String(employe._id), role: employe.role },
    config.secretJwt, { expiresIn: HUIT_HEURES })
  res.json({ jeton, utilisateur: { id: employe._id, nom: employe.nom, email: employe.email, role: employe.role } })
})

routeur.get('/auth/moi', exigerConnexion, async (req, res) => {
  res.json(await trouverEmploye(req.utilisateur.id))
})

routeur.get('/employes', gestion, async (req, res) => {
  res.json(await lister(Employe, req, res, {
    filtres: ['role', 'actif', 'email'],
    tris: ['nom', 'role', 'creeLe'],
    recherche: ['nom', 'email'],
    triDefaut: { nom: 1 }
  }))
})

routeur.get('/employes/:id', gestion, async (req, res) => {
  res.json(await trouverEmploye(req.params.id))
})

routeur.post('/employes', gestion, async (req, res) => {
  const { motDePasse, ...donnees } = champsAutorises(req.body, [...CHAMPS, 'motDePasse'])
  verifierMotDePasse(motDePasse)
  verifierRoleAttribuable(req, donnees.role)
  const employe = new Employe({ ...donnees, motDePasse: await bcrypt.hash(motDePasse, 10) })
  res.status(201).json(await employe.save())
})

routeur.put('/employes/:id', gestion, async (req, res) => {
  const donnees = champsAutorises(req.body, CHAMPS)
  verifierRoleAttribuable(req, donnees.role)
  const employe = await Employe.findById(verifierId(req.params.id)).select('+motDePasse')
  if (!employe) throw new ErreurApi(404, 'Employé introuvable')
  verifierCible(req, employe)
  employe.overwrite({ ...donnees, motDePasse: employe.motDePasse, creeLe: employe.creeLe })
  res.json(await employe.save())
})

routeur.patch('/employes/:id', gestion, async (req, res) => {
  const { motDePasse, ...donnees } = champsAutorises(req.body, [...CHAMPS, 'motDePasse'])
  const employe = await trouverEmploye(req.params.id)
  verifierCible(req, employe)
  if (donnees.role !== undefined) verifierRoleAttribuable(req, donnees.role)
  if (String(employe._id) === req.utilisateur.id &&
      (donnees.actif === false || (donnees.role && donnees.role !== employe.role))) {
    throw new ErreurApi(409, 'Vous ne pouvez pas vous désactiver ni changer votre propre rôle')
  }
  if (motDePasse !== undefined) {
    verifierMotDePasse(motDePasse)
    employe.motDePasse = await bcrypt.hash(motDePasse, 10)
  }
  employe.set(donnees)
  res.json(await employe.save())
})

routeur.delete('/employes/:id', exigerRole('admin'), async (req, res) => {
  const employe = await trouverEmploye(req.params.id)
  const commandes = await mongoose.connection.collection('commandes').countDocuments({ serveurId: employe._id })
  if (commandes > 0) {
    throw new ErreurApi(409, `Cet employé a servi ${commandes} commande(s) : désactivez-le plutôt (actif: false)`)
  }
  await employe.deleteOne()
  res.status(204).end()
})

export default routeur