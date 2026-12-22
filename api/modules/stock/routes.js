import { Router } from 'express'
import mongoose from 'mongoose'
import { ErreurApi } from '../../socle/erreurs.js'
import { verifierId } from '../../socle/ids.js'
import { champsAutorises } from '../../socle/corps.js'
import { lister } from '../../socle/filtres.js'
import { exigerConnexion, exigerRole } from '../../socle/droits.js'
import { Ingredient, MouvementStock } from './modele.js'
import { creerMouvement } from './controleur.js'

const routeur = Router()
const ecriture = exigerRole('admin', 'gerant')


const CHAMPS = ['nom', 'unite', 'seuilAlerte', 'prixUnitaire', 'fournisseurId']


const lire = (collection, id) => mongoose.connection.collection(collection).findOne({ _id: id })

async function trouver(Modele, id, nom) {
  const document = await Modele.findById(verifierId(id))
  if (!document) throw new ErreurApi(404, `${nom} introuvable`)
  return document
}

async function verifierFournisseur(valeur) {
  const id = verifierId(valeur, 'fournisseurId')
  if (!await lire('fournisseurs', id)) {
    throw new ErreurApi(400, 'Fournisseur inconnu', { fournisseurId: valeur })
  }
  return id
}

// ---------- /ingredients (routes fixes AVANT /:id) ----------
router.get('/ingredients/alertes', exigerConnexion, async (req, res) => {
  res.json(await Ingredient.find({ $expr: { $lte: ['$stock', '$seuilAlerte'] } }));
});

router.get('/ingredients', exigerConnexion, async (req, res) => {
  const filtre = {};
  if (req.query.fournisseurId !== undefined) {
    if (!estId(req.query.fournisseurId)) {
      return res.status(400).json({
        message: 'fournisseurId invalide',
        details: { fournisseurId: req.query.fournisseurId },
      });
    }
    filtre.fournisseurId = new mongoose.Types.ObjectId(req.query.fournisseurId);
  }
  res.json(await Ingredient.find(filtre).sort({ nom: 1 }));
});

router.get('/ingredients/:id', exigerConnexion, async (req, res) => {
  if (!estId(req.params.id))
    return res.status(400).json({ message: 'Identifiant invalide', details: {} });
  const ing = await Ingredient.findById(req.params.id);
  if (!ing) return res.status(404).json({ message: 'Ingrédient introuvable', details: {} });
  res.json(ing);
});

router.post('/ingredients', ECRITURE, async (req, res) => {
  const data = garderChamps(req.body, ['stock']);
  if (!(await fournisseurExiste(data.fournisseurId)))
    return res.status(400).json({ message: 'fournisseurId inconnu', details: { fournisseurId: data.fournisseurId } });
  res.status(201).json(await Ingredient.create(data));
});

// "stock" n'est PAS accepté ici : il ne bouge que par les mouvements
router.patch('/ingredients/:id', ECRITURE, async (req, res) => {
  if (!estId(req.params.id))
    return res.status(400).json({ message: 'Identifiant invalide', details: {} });
  const data = garderChamps(req.body);
  if (data.fournisseurId !== undefined && !(await fournisseurExiste(data.fournisseurId)))
    return res.status(400).json({ message: 'fournisseurId inconnu', details: {} });
  const ing = await Ingredient.findByIdAndUpdate(req.params.id, data, { new: true, runValidators: true });
  if (!ing) return res.status(404).json({ message: 'Ingrédient introuvable', details: {} });
  res.json(ing);
});

router.delete('/ingredients/:id', ECRITURE, async (req, res) => {
  if (!estId(req.params.id))
    return res.status(400).json({ message: 'Identifiant invalide', details: {} });
  if (await MouvementStock.exists({ ingredientId: req.params.id }))
    return res.status(409).json({ message: 'Cet ingrédient a des mouvements, suppression impossible', details: {} });
  const ing = await Ingredient.findByIdAndDelete(req.params.id);
  if (!ing) return res.status(404).json({ message: 'Ingrédient introuvable', details: {} });
  res.status(204).end();
});

// ---------- /mouvementsStock ----------
router.get('/mouvementsStock', exigerConnexion, async (req, res) => {
  const filtre = {};
  if (estId(req.query.ingredientId)) filtre.ingredientId = req.query.ingredientId;
  if (['entree', 'sortie', 'ajustement'].includes(req.query.type)) filtre.type = req.query.type;
  res.json(await MouvementStock.find(filtre).sort({ date: -1 }));
});

router.get('/mouvementsStock/:id', exigerConnexion, async (req, res) => {
  if (!estId(req.params.id))
    return res.status(400).json({ message: 'Identifiant invalide', details: {} });
  const m = await MouvementStock.findById(req.params.id);
  if (!m) return res.status(404).json({ message: 'Mouvement introuvable', details: {} });
  res.json(m);
});

router.post('/mouvementsStock', ECRITURE, creerMouvement);

export default router;
