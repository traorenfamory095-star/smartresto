import mongoose from 'mongoose';
import { Ingredient, MouvementStock } from './stock.model.js';

export async function creerMouvement(req, res) {
  const { ingredientId, type, quantite, motif } = req.body;

  if (!mongoose.isValidObjectId(ingredientId))
    return res.status(400).json({ message: 'ingredientId invalide', details: { ingredientId } });
  if (!['entree', 'sortie', 'ajustement'].includes(type))
    return res.status(400).json({ message: 'type invalide', details: { type } });
  if (typeof quantite !== 'number' || !Number.isFinite(quantite) || quantite === 0)
    return res.status(400).json({ message: 'quantite invalide', details: { quantite } });
  if (type !== 'ajustement' && quantite < 0)
    return res.status(400).json({ message: 'quantite doit être positive', details: { quantite } });

  // Variation signée du stock
  const delta = type === 'sortie' ? -quantite : quantite;

  // Un delta négatif n'est appliqué que si le stock suffit (atomique)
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
    // Annulation : on remet le stock comme avant
    await Ingredient.updateOne({ _id: ingredientId }, { $inc: { stock: -delta } });
    throw err;
  }
}