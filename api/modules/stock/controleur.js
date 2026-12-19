import { ErreurApi } from '../../socle/erreurs.js'
import { verifierId } from '../../socle/ids.js'
import { champsAutorises } from '../../socle/corps.js'
import { Ingredient, MouvementStock } from './modele.js'
import { TYPES, calculerDelta } from './logique.js'

export async function creerMouvement(req, res) {
  const { ingredientId, type, quantite, motif } =
    champsAutorises(req.body, ['ingredientId', 'type', 'quantite', 'motif'])
  const id = verifierId(ingredientId, 'ingredientId')

  if (!TYPES.includes(type)) throw new ErreurApi(400, 'Type invalide', { type })
  const delta = calculerDelta(type, quantite)
  if (delta === null) throw new ErreurApi(400, 'Quantité invalide', { quantite })


  const filtre = { _id: id }
  if (delta < 0) filtre.stock = { $gte: -delta }
  const modifie = await Ingredient.findOneAndUpdate(
    filtre,
    { $inc: { stock: delta } },
    { returnDocument: 'after' }
  )

  if (!modifie) {
    if (!await Ingredient.exists({ _id: id })) throw new ErreurApi(404, 'Ingrédient introuvable')
    throw new ErreurApi(409, 'Stock insuffisant', { quantite })
  }
  
  try {
    const mouvement = await MouvementStock.create({
      ingredientId: id,
      type,
      quantite,
      motif: typeof motif === 'string' ? motif : undefined
    })
    res.status(201).json(mouvement)
  } catch (erreur) {
    await Ingredient.updateOne({ _id: id }, { $inc: { stock: -delta } })
    throw erreur
  }
}
