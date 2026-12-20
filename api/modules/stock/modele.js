import mongoose from 'mongoose';

const ingredientSchema = new mongoose.Schema({
  nom: { type: String, required: true, trim: true, minlength: 2, maxlength: 80 },
  unite: { type: String, required: true, trim: true, maxlength: 20 },
  stock: { type: Number, required: true, min: 0, default: 0 },
  seuilAlerte: { type: Number, required: true, min: 0 },
  prixUnitaire: { type: Number, required: true, min: 0 },
  fournisseurId: { type: mongoose.Schema.Types.ObjectId, required: true },
});
ingredientSchema.index({ nom: 1 });

const mouvementSchema = new mongoose.Schema({
  ingredientId: { type: mongoose.Schema.Types.ObjectId, ref: 'Ingredient', required: true },
  type: { type: String, required: true, enum: ['entree', 'sortie', 'ajustement'] },
  quantite: { type: Number, required: true },
  date: { type: Date, default: Date.now },
  motif: { type: String, trim: true, maxlength: 200 },
});
mouvementSchema.index({ ingredientId: 1, date: -1 });

export const Ingredient = mongoose.model('Ingredient', ingredientSchema, 'ingredients');
export const MouvementStock = mongoose.model('MouvementStock', mouvementSchema, 'mouvementsStock');
