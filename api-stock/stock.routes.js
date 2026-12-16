import { Router } from 'express';
import mongoose from 'mongoose';
import { Ingredient, MouvementStock } from './stock.model.js';
import { creerMouvement } from './stock.controller.js';
import { exigerConnexion, exigerRoles } from '<chemin du socle>';

const CHAMPS = ['nom', 'unite', 'seuilAlerte', 'prixUnitaire', 'fournisseurId'];
const ECRITURE = exigerRoles('admin', 'gerant');

function garderChamps(body, extra = []) {
  const out = {};
  for (const c of [...CHAMPS, ...extra]) if (body[c] !== undefined) out[c] = body[c];
  return out;
}

async function fournisseurExiste(id) {
  if (!mongoose.isValidObjectId(id)) return false;
  const doc = await mongoose.connection
    .collection('fournisseurs')
    .findOne({ _id: new mongoose.Types.ObjectId(id) });
  return !!doc;
}

// ---------- /ingredients ----------
export const ingredientsRouter = Router();

// Les routes fixes AVANT /:id
ingredientsRouter.get('/alertes', exigerConnexion, async (req, res) => {
  const liste = await Ingredient.find({ $expr: { $lte: ['$stock', '$seuilAlerte'] } });
  res.json(liste);
});

ingredientsRouter.get('/', exigerConnexion, async (req, res) => {
  res.json(await Ingredient.find().sort({ nom: 1 }));
});

ingredientsRouter.get('/:id', exigerConnexion, async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id))
    return res.status(400).json({ message: 'Identifiant invalide', details: {} });
  const ing = await Ingredient.findById(req.params.id);
  if (!ing) return res.status(404).json({ message: 'Ingrédient introuvable', details: {} });
  res.json(ing);
});

ingredientsRouter.post('/', ECRITURE, async (req, res) => {
  const data = garderChamps(req.body, ['stock']);
  if (!(await fournisseurExiste(data.fournisseurId)))
    return res.status(400).json({ message: 'fournisseurId inconnu', details: { fournisseurId: data.fournisseurId } });
  res.status(201).json(await Ingredient.create(data));
});

// PATCH : "stock" n'est PAS accepté ici, il ne bouge que par les mouvements
ingredientsRouter.patch('/:id', ECRITURE, async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id))
    return res.status(400).json({ message: 'Identifiant invalide', details: {} });
  const data = garderChamps(req.body);
  if (data.fournisseurId !== undefined && !(await fournisseurExiste(data.fournisseurId)))
    return res.status(400).json({ message: 'fournisseurId inconnu', details: {} });
  const ing = await Ingredient.findByIdAndUpdate(req.params.id, data, { new: true, runValidators: true });
  if (!ing) return res.status(404).json({ message: 'Ingrédient introuvable', details: {} });
  res.json(ing);
});

ingredientsRouter.delete('/:id', ECRITURE, async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id))
    return res.status(400).json({ message: 'Identifiant invalide', details: {} });
  if (await MouvementStock.exists({ ingredientId: req.params.id }))
    return res.status(409).json({ message: 'Cet ingrédient a des mouvements, suppression impossible', details: {} });
  const ing = await Ingredient.findByIdAndDelete(req.params.id);
  if (!ing) return res.status(404).json({ message: 'Ingrédient introuvable', details: {} });
  res.status(204).end();
});

// ---------- /mouvementsStock ----------
export const mouvementsRouter = Router();

mouvementsRouter.get('/', exigerConnexion, async (req, res) => {
  const filtre = {};
  if (req.query.ingredientId && mongoose.isValidObjectId(req.query.ingredientId))
    filtre.ingredientId = req.query.ingredientId;
  if (['entree', 'sortie', 'ajustement'].includes(req.query.type)) filtre.type = req.query.type;
  res.json(await MouvementStock.find(filtre).sort({ date: -1 }));
});

mouvementsRouter.get('/:id', exigerConnexion, async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id))
    return res.status(400).json({ message: 'Identifiant invalide', details: {} });
  const m = await MouvementStock.findById(req.params.id);
  if (!m) return res.status(404).json({ message: 'Mouvement introuvable', details: {} });
  res.json(m);
});

mouvementsRouter.post('/', ECRITURE, creerMouvement);