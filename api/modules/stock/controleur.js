import mongoose from 'mongoose';
import { Ingredient, MouvementStock } from './modele.js';
import { TYPES, calculerDelta } from './logique.js';

export async function creerMouvement(req, res) {
  const { ingredientId, type, quantite, motif } = req.body ?? {};

  if (!mongoose.isObjectIdOrHexString(ingredientId))
    return res.status(400).json({ message: 'ingredientId invalide', details: { ingredientId } });
    if (!TYPES.includes(type))
    return res.status(400).json({ message: 'type invalide', details: { type } });

  const delta = calculerDelta(type, quantite);
  if (delta === null)
    return res.status(400).json({ message: 'quantite invalide', details: { quantite } });

  const filtre = { _id: ingredientId };
  if (delta < 0) filtre.stock = { $gte: -delta };

  const maj = await Ingredient.findOneAndUpdate(filtre, { $inc: { stock: delta } }, { new: true });

  if (!maj) {
    const existe = await Ingredient.exists({ _id: ingredientId });
    if (!existe) return res.status(404).json({ message: 'Ingrédient introuvable', details: {} });
    return res.status(409).json({ message: 'Stock insuffisant', details: { quantite } });
  }

  try {
    const mouvement = await MouvementStock.create({
      ingredientId,
      type,
      quantite,
      motif: typeof motif === 'string' ? motif : undefined,
    });
    return res.status(201).json(mouvement);
  } catch (err) {
    await Ingredient.updateOne({ _id: ingredientId }, { $inc: { stock: -delta } });
    throw err;
  }
}