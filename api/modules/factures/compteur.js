import { readFileSync } from 'node:fs'
import { Facture, CompteurFacture } from './modele.js'
import {
  anneeFacturation,
  prefixeFacture,
  plusGrandeSequence,
  formaterNumeroFacture
} from './numerotation.js'

function lireHistorique() {
  const fichier = new URL('../../../db/factures.json', import.meta.url)
  const factures = JSON.parse(readFileSync(fichier, 'utf8'))
  if (!Array.isArray(factures)) throw new Error('Historique des factures invalide')
  return factures
}

async function reconcilierCompteur(id, maximum) {
  try {
    // Crée le compteur annuel s'il n'existe pas, ou remonte sa valeur.
    // $max ne peut jamais faire descendre la séquence.
    await CompteurFacture.updateOne(
      { _id: id },
      { $max: { sequence: maximum } },
      { upsert: true, setDefaultsOnInsert: false }
    )
  } catch (erreur) {
    // Deux créations simultanées du compteur peuvent se heurter à l'index _id.
    if (erreur.code !== 11000) throw erreur

    const resultat = await CompteurFacture.updateOne(
      { _id: id },
      { $max: { sequence: maximum } }
    )
    if (resultat.matchedCount !== 1) throw erreur
  }
}

// Le même instant doit être utilisé ensuite pour le champ creeLe de la facture.
export async function allouerNumeroFacture(date = new Date()) {
  const annee = anneeFacturation(date)
  const prefixe = prefixeFacture(annee)
  const id = `factures:${annee}`

  // Lecture seule : le compteur tient compte de la base ET du fichier de départ.
  const factures = await Facture.find(
    { numero: { $regex: '^' + prefixe } },
    { numero: 1, _id: 0 }
  ).lean()

  const maximum = Math.max(
    plusGrandeSequence(factures, annee),
    plusGrandeSequence(lireHistorique(), annee)
  )

  await reconcilierCompteur(id, maximum)

  // L'incrémentation et la lecture de la nouvelle séquence sont atomiques.
  const compteur = await CompteurFacture.findOneAndUpdate(
    { _id: id, sequence: { $lt: Number.MAX_SAFE_INTEGER } },
    { $inc: { sequence: 1 } },
    { returnDocument: 'after' }
  )

  if (!compteur) {
    throw new Error('Compteur de factures indisponible ou épuisé')
  }

  return formaterNumeroFacture(annee, compteur.sequence)
}
