import fs from 'node:fs'
import express from 'express'
import cors from 'cors'
import mongoose from 'mongoose'
import { config } from './config.js'
import { formaterJson } from './socle/json.js'
import { ErreurApi, gererErreurs } from './socle/erreurs.js'

export async function creerApp() {
  const app = express()
  app.set('json replacer', formaterJson)
  app.use(cors({ origin: config.origineFront, exposedHeaders: ['X-Total-Count'] }))
  app.use(express.json())

  app.get('/sante', (req, res) => {
    const connectee = mongoose.connection.readyState === 1
    res.status(connectee ? 200 : 503).json({ api: 'ok', base: connectee ? 'connectée' : 'déconnectée' })
  })

  // Chaque dossier api/modules/<module>/routes.js est chargé automatiquement :
  // personne n'a besoin de modifier ce fichier pour ajouter ses routes.
  const dossier = new URL('./modules/', import.meta.url)
  for (const nom of fs.readdirSync(dossier).sort()) {
    const fichier = new URL(`${nom}/routes.js`, dossier)
    if (!fs.existsSync(fichier)) continue
    const { default: routeur } = await import(fichier.href)
    app.use(routeur)
  }

  app.use((req) => {
    throw new ErreurApi(404, `Route inconnue : ${req.method} ${req.path}`)
  })
  app.use(gererErreurs)
  return app
}
