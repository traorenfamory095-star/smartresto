import { Router } from 'express'
import { ErreurApi } from '../../socle/erreurs.js'
import { verifierId } from '../../socle/ids.js'
import { champsAutorises } from '../../socle/corps.js'
import { lister } from '../../socle/filtres.js'
import { exigerConnexion } from '../../socle/droits.js'
import { Avis } from './modele.js'

const routeur = Router()

routeur.get('/avis', async (req, res) => {
    res.json(await lister(Avis, req, res, {
        filtres: ['platId', 'statut', 'note'],
        tris: ['note', 'creeLe'],
        recherche: ['nomClient', 'commentaire'],
        triDefaut: { creeLe: -1 }
    }))
})

routeur.get('/avis/:id', async (req, res) => {
    const avis = await Avis.findById(verifierId(req.params.id))
    if (!avis) throw new ErreurApi(404, 'Avis introuvable')
    res.json(avis)
})

routeur.post('/avis', exigerConnexion, async (req, res) => {
    const corps = champsAutorises(req.body, ['platId', 'commandeId', 'nomClient', 'note', 'commentaire'])
    const donnees = {
        platId: verifierId(corps.platId, 'platId'),
        nomClient: corps.nomClient,
        note: corps.note,
        commentaire: corps.commentaire
    }
    if (corps.commandeId !== undefined && corps.commandeId !== null && corps.commandeId !== '') {
        donnees.commandeId = verifierId(corps.commandeId, 'commandeId')
    }
    const cree = await Avis.create(donnees)
    res.status(201).json(cree)
})

export default routeur
