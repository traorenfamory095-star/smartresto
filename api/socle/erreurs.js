import mongoose from 'mongoose'

export class ErreurApi extends Error {
  constructor(statut, message, details = {}) {
    super(message)
    this.statut = statut
    this.details = details
  }
}

export function gererErreurs(erreur, req, res, next) {
  if (res.headersSent) return next(erreur)
  let statut = 500
  let message = 'Erreur interne du serveur'
  let details = {}

  if (erreur instanceof ErreurApi) {
    ({ statut, message, details } = erreur)
  } else if (erreur instanceof mongoose.Error.ValidationError) {
    statut = 400
    message = 'Données invalides'
    details = Object.fromEntries(Object.values(erreur.errors).map((e) => [e.path, e.message]))
  } else if (erreur instanceof mongoose.Error.CastError) {
    statut = 400
    message = `Valeur invalide pour « ${erreur.path} »`
  } else if (erreur.code === 11000) {
    statut = 409
    message = 'Cette valeur existe déjà'
    details = erreur.keyValue ?? {}
  } else if (erreur.type === 'entity.parse.failed') {
    statut = 400
    message = 'JSON mal formé'
  } else {
    console.error(erreur)
  }
  res.status(statut).json({ message, details })
}
