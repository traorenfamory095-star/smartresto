import mongoose from 'mongoose'

const { ObjectId } = mongoose.Schema.Types

const fournisseurSchema = new mongoose.Schema({
  nom: { type: String, required: true, trim: true, minlength: 2, maxlength: 120 },
  categorie: {
    type: String,
    required: true,
    trim: true,
    enum: ['Poissons', 'Viandes', 'Légumes et fruits', 'Boissons']
  },
  contact: { type: String, default: '', trim: true, maxlength: 120 },
  telephone: { type: String, default: '', trim: true, maxlength: 40 },
  email: { type: String, default: '', trim: true, lowercase: true, maxlength: 160 },
  adresse: { type: String, default: '', trim: true, maxlength: 200 }
})

fournisseurSchema.index({ nom: 1 })
fournisseurSchema.index({ categorie: 1 })

const ligneApprovisionnementSchema = new mongoose.Schema({
  ingredientId: { type: ObjectId, required: true },
  quantite: { type: Number, required: true, min: 0.000001 },
  prixUnitaire: { type: Number, required: true, min: 0 }
}, { _id: false })

const approvisionnementSchema = new mongoose.Schema({
  fournisseurId: { type: ObjectId, required: true, index: true },
  dateCommande: { type: String, required: true },
  dateLivraisonPrevue: { type: String, default: null },
  dateReception: { type: String, default: null },
  statut: {
    type: String,
    enum: ['commande', 'recue', 'a_verifier'],
    default: 'commande',
    index: true
  },
  lignes: {
    type: [ligneApprovisionnementSchema],
    validate: {
      validator: (lignes) => Array.isArray(lignes) && lignes.length > 0,
      message: 'Au moins une ligne est requise'
    }
  }
})

approvisionnementSchema.index({ fournisseurId: 1, statut: 1 })
approvisionnementSchema.index({ dateCommande: -1 })

export const Fournisseur = mongoose.model('Fournisseur', fournisseurSchema, 'fournisseurs')
export const Approvisionnement = mongoose.model('Approvisionnement', approvisionnementSchema, 'approvisionnements')
