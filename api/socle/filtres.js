import { ErreurApi } from './erreurs.js'
import { verifierId } from './ids.js'

const echapper = (texte) => texte.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

// Filtres, tri, pagination et recherche à la façon de JSON Server.
// Exemple : lister(Plat, req, res, { filtres: ['categorieId', 'disponible'], tris: ['prix'], recherche: ['nom'] })
export async function lister(Modele, req, res, { filtres = [], tris = [], recherche = [], triDefaut = { _id: 1 } } = {}) {
  const { _sort, _order, _limit, _page, q, ...autres } = req.query
  const conditions = {}

  for (const [champ, valeur] of Object.entries(autres)) {
    if (champ !== 'id' && !filtres.includes(champ)) {
      throw new ErreurApi(400, `Filtre inconnu : ${champ}`)
    }
    const cle = champ === 'id' ? '_id' : champ
    const valeurs = [valeur].flat()
    if (cle === '_id' || Modele.schema.path(cle)?.instance === 'ObjectId') {
      valeurs.forEach((v) => verifierId(v, champ))
    }
    if (Modele.schema.path(cle)?.instance === 'Boolean') {
      for (const [index, bool] of valeurs.entries()) {
        if (bool === 'true') valeurs[index] = true
        else if (bool === 'false') valeurs[index] = false
        else throw new ErreurApi(400, `Valeur booléenne invalide : ${champ}`)
      }
    }
    conditions[cle] = { $in: valeurs }
  }

  if (q !== undefined) {
    if (!recherche.length || typeof q !== 'string') throw new ErreurApi(400, 'Recherche « q » non disponible')
    const motif = new RegExp(echapper(q), 'i')
    conditions.$or = recherche.map((champ) => ({ [champ]: motif }))
  }

  let tri = triDefaut
  if (_sort !== undefined) {
    const ordres = String(_order ?? '').split(',')
    tri = Object.fromEntries(String(_sort).split(',').map((champ, i) => {
      if (champ !== 'id' && !tris.includes(champ)) throw new ErreurApi(400, `Tri inconnu : ${champ}`)
      return [champ === 'id' ? '_id' : champ, ordres[i]?.toLowerCase() === 'desc' ? -1 : 1]
    }))
  }

  const entier = (valeur, nom) => {
    const nombre = Number(valeur)
    if (!Number.isInteger(nombre) || nombre < 1) throw new ErreurApi(400, `${nom} doit être un entier positif`)
    return nombre
  }

  const requete = Modele.find(conditions).sort(tri)
  if (_limit !== undefined || _page !== undefined) {
    const limite = _limit === undefined ? 10 : entier(_limit, '_limit')
    const page = _page === undefined ? 1 : entier(_page, '_page')
    requete.skip((page - 1) * limite).limit(limite)
    res.set('X-Total-Count', String(await Modele.countDocuments(conditions)))
  }
  return requete.lean()
}
