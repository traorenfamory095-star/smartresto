import mongoose from 'mongoose'
import { config } from './config.js'
import { creerApp } from './app.js'

try {
  await mongoose.connect(config.mongoUri, { serverSelectionTimeoutMS: 5000 })
} catch (erreur) {
  console.error(`Impossible de joindre MongoDB (${erreur.message}). Vérifiez que le service est démarré et MONGODB_URI dans .env.`)
  process.exit(1)
}

const app = await creerApp()
app.listen(config.port, (erreur) => {
  if (erreur) {
    console.error(`Le port ${config.port} est indisponible : ${erreur.message}`)
    process.exit(1)
  }
  console.log(`API SmartResto sur http://localhost:${config.port}`)
})
