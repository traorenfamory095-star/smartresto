import mongoose from 'mongoose'

const platSchema = new mongoose.Schema({
  categorieId: {
    type: mongoose.Schema.Types.ObjectId,
    required: [true, 'la catégorie est obligatoire']
  },
  nom: {
    type: String,
    required: [true, 'le nom est obligatoire'],
    trim: true,
    minlength: [2, '2 caractères minimum'],
    maxlength: [100, '100 caractères maximum']
  },
  description: {
    type: String,
    trim: true,
    default: '',
    maxlength: [500, '500 caractères maximum']
  },
  prix: {
    type: Number,
    required: [true, 'le prix est obligatoire'],
    min: [0.01, 'le prix doit être supérieur à 0']
  },
  tempsPreparationMin: {
    type: Number,
    required: [true, 'le temps de préparation est obligatoire'],
    min: [1, '1 minute minimum'],
    validate: {
      validator: Number.isInteger,
      message: 'un nombre entier est attendu'
    }
  },
  disponible: {
    type: Boolean,
    default: true
  },
  imageUrl: {
    type: String,
    trim: true,
    default: '',
    maxlength: [500, '500 caractères maximum'],
    validate: {
      validator: (valeur) => !valeur || /^https?:\/\/\S+$/i.test(valeur),
      message: 'le lien doit commencer par http:// ou https://'
    }
  }
})

platSchema.index({ categorieId: 1, disponible: 1 })
platSchema.index({ nom: 1 })

export const Plat = mongoose.model('Plat', platSchema, 'plats')
