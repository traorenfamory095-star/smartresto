// npm run db:import : vide les collections présentes dans db/ puis les remplit. Relançable à volonté.
import fs from 'node:fs'
import mongoose from 'mongoose'
import bcrypt from 'bcryptjs'
import { config } from '../config.js'
import { idDeDepart } from '../socle/ids.js'

const REFERENCES = {
  categorieId: 'categories', tableId: 'tables', serveurId: 'employes', commandeId: 'commandes',
  platId: 'plats', fournisseurId: 'fournisseurs', ingredientId: 'ingredients', factureId: 'factures'
}
const HORODATAGE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/
const JOUR = /^\d{4}-\d{2}-\d{2}$/
// Jours seuls à convertir en vraie date, parce que leur modèle Mongoose déclare `Date`
// (l'API crée ces champs en Date : sans conversion, texte et dates se mélangeraient).
// Les autres jours seuls (date d'une réservation…) restent du texte.
const JOURS_EN_DATE = { mouvementsStock: ['date'] }
const dossier = new URL('../../db/', import.meta.url)

try {
  const donnees = {}
  for (const fichier of fs.readdirSync(dossier).filter((f) => f.endsWith('.json')).sort()) {
    donnees[fichier.slice(0, -5)] = JSON.parse(fs.readFileSync(new URL(fichier, dossier), 'utf8'))
  }
  const connus = Object.fromEntries(Object.entries(donnees).map(([nom, liste]) => [nom, new Set(liste.map((d) => d.id))]))

  const convertir = (valeur, cle, origine) => {
    if (Array.isArray(valeur)) return valeur.map((v) => convertir(v, cle, origine))
    if (REFERENCES[cle] && valeur !== null && valeur !== undefined) {
      if (!connus[REFERENCES[cle]]?.has(valeur)) {
        throw new Error(`Référence cassée dans db/${origine} : ${cle} = ${valeur}`)
      }
      return idDeDepart(REFERENCES[cle], valeur)
    }
    if (valeur && typeof valeur === 'object') {
      return Object.fromEntries(Object.entries(valeur).map(([c, v]) => [c, convertir(v, c, origine)]))
    }
    // Les horodatages sont à l'heure de Goma (UTC+2). Les jours seuls restent du texte,
    // sauf ceux de JOURS_EN_DATE, convertis à minuit heure de Goma.
    if (typeof valeur === 'string' && HORODATAGE.test(valeur)) return new Date(`${valeur}+02:00`)
    if (typeof valeur === 'string' && JOUR.test(valeur) && JOURS_EN_DATE[origine.slice(0, -5)]?.includes(cle)) {
      return new Date(`${valeur}T00:00:00+02:00`)
    }
    return valeur
  }

  // Tout est converti et vérifié avant de toucher à la base.
  const collections = {}
  for (const [nom, liste] of Object.entries(donnees)) {
    collections[nom] = liste.map(({ id, motDePasse, ...reste }) => ({
      _id: idDeDepart(nom, id),
      ...convertir(reste, null, `${nom}.json`),
      ...(motDePasse && { motDePasse: bcrypt.hashSync(motDePasse, 10) })
    }))
  }

  await mongoose.connect(config.mongoUri, { serverSelectionTimeoutMS: 5000 })
  for (const [nom, documents] of Object.entries(collections)) {
    const collection = mongoose.connection.collection(nom)
    await collection.deleteMany({})
    if (documents.length) await collection.insertMany(documents)
    console.log(`${nom} : ${documents.length}`)
  }
  console.log('Import terminé.')
} catch (erreur) {
  console.error(`Import interrompu : ${erreur.message}`)
  process.exitCode = 1
} finally {
  await mongoose.disconnect()
}
