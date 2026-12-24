<script setup>
import { computed, reactive, ref, watch } from 'vue'

const route = useRoute()
const router = useRouter()

const { lireIngredient, modifierIngredient, supprimerIngredient, listerFournisseurs } = useStock()
const { succes, erreur } = useNotifier()

const id = computed(() => String(route.params.id))

useHead({ title: 'Détail de l’ingrédient | SmartResto' })

const {
  data: ingredient,
  pending,
  error: erreurChargement,
  refresh,
} = await useAsyncData(
  () => `stock-ingredient-${id.value}`,
  () => lireIngredient(id.value),
)

const formulaire = reactive({
  nom: '',
  unite: 'kg',
  seuilAlerte: 0,
  prixUnitaire: 0,
  fournisseurId: '',
})

const enregistrement = ref(false)
const suppression = ref(false)
const erreurFormulaire = ref('')
const confirmationSuppression = ref(false)

const {
  data: fournisseurs,
  error: erreurFournisseurs,
} = await useAsyncData(
  'stock-detail-fournisseurs',
  listerFournisseurs,
  { default: () => [] },
)

watch(
  ingredient,
  (valeur) => {
    if (!valeur) return

    formulaire.nom = valeur.nom ?? ''
    formulaire.unite = valeur.unite ?? 'kg'
    formulaire.seuilAlerte = Number(valeur.seuilAlerte ?? 0)
    formulaire.prixUnitaire = Number(valeur.prixUnitaire ?? 0)
    formulaire.fournisseurId = valeur.fournisseurId ?? ''
  },
  { immediate: true },
)

const estEnAlerte = computed(() =>
  ingredient.value.stock <= ingredient.value.seuilAlerte,
)

const nomFournisseur = computed(() =>
  (fournisseurs.value ?? []).find((f) => f.id === ingredient.value?.fournisseurId)?.nom,
)

const unites = computed(() => unitesProposees(ingredient.value?.unite))

async function enregistrer() {
  erreurFormulaire.value = validerIngredient(formulaire)

  if (erreurFormulaire.value || enregistrement.value) return

  enregistrement.value = true

  try {
    await modifierIngredient(id.value, formulaire)

    succes('Ingrédient mis à jour avec succès.')
    await refresh()
  } catch (e) {
    erreur(e)
  } finally {
    enregistrement.value = false
  }
}

async function confirmerSuppression() {
  if (suppression.value) return

  suppression.value = true

  try {
    await supprimerIngredient(id.value)

    succes('Ingrédient supprimé avec succès.')
    await router.push('/stock')
  } catch (e) {
    erreur(e)
  } finally {
    suppression.value = false
    confirmationSuppression.value = false
  }
}
</script>

<template>
  <main class="min-h-screen space-y-6 bg-bg p-4 text-ink sm:p-6">
    <header class="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
      <div>
        <h1 class="text-2xl font-bold tracking-tight text-head sm:text-3xl">
          Détail de l’ingrédient
        </h1>
        <p class="mt-2 text-sm text-mut">
          Consultez et modifiez les informations de votre inventaire.
        </p>
      </div>

      <NuxtLink
        to="/stock"
        class="inline-flex items-center justify-center rounded-xl border border-line bg-card px-4 py-3 text-sm font-semibold text-ink transition-colors hover:border-pri hover:text-pri"
      >
        ← Retour au stock
      </NuxtLink>
    </header>

    <section
      v-if="pending"
      class="rounded-carte border border-line bg-card p-8 text-center text-mut"
    >
      Chargement de l’ingrédient...
    </section>

    <section
      v-else-if="erreurChargement || !ingredient"
      class="rounded-carte border border-err/30 bg-card p-6"
    >
      <h2 class="font-semibold text-err">
        Ingrédient introuvable
      </h2>
      <p class="mt-2 text-sm text-mut">
        Vérifiez l’identifiant ou réessayez le chargement.
      </p>
      <button
        type="button"
        class="mt-4 rounded-xl bg-degrade px-4 py-2.5 font-semibold text-on-pri"
        @click="refresh()"
      >
        Réessayer
      </button>
    </section>

    <template v-else>
      <!-- Résumé -->
      <section class="rounded-carte border border-line bg-card p-5 sm:p-6">
        <div class="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p class="text-sm text-mut">Ingrédient</p>
            <h2 class="mt-1 text-2xl font-bold text-head">
              {{ ingredient.nom }}
            </h2>
            <p class="mt-2 text-sm text-mut">
              {{ nomFournisseur ?? 'Fournisseur non trouvé' }}
            </p>
          </div>

          <span
            class="rounded-full px-3 py-1.5 text-xs font-semibold"
            :class="estEnAlerte
              ? 'bg-err/10 text-err'
              : 'bg-ok/10 text-ok'"
          >
            {{ estEnAlerte ? 'Stock faible' : 'Stock normal' }}
          </span>
        </div>

        <div class="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div class="rounded-xl bg-soft p-4">
            <p class="text-sm text-mut">Stock disponible</p>
            <p class="mt-2 text-xl font-bold text-head">
              {{ formaterQuantite(ingredient.stock) }}
              <span class="text-sm font-medium text-mut">
                {{ ingredient.unite }}
              </span>
            </p>
          </div>

          <div class="rounded-xl bg-soft p-4">
            <p class="text-sm text-mut">Seuil d’alerte</p>
            <p class="mt-2 text-xl font-bold text-head">
              {{ formaterQuantite(ingredient.seuilAlerte) }}
              <span class="text-sm font-medium text-mut">
                {{ ingredient.unite }}
              </span>
            </p>
          </div>

          <div class="rounded-xl bg-soft p-4">
            <p class="text-sm text-mut">Prix unitaire</p>
            <p class="mt-2 text-xl font-bold text-head">
              {{ formaterPrix(ingredient.prixUnitaire) }}
            </p>
          </div>
        </div>

        <div class="mt-5 flex flex-wrap gap-3">
          <NuxtLink
            :to="`/stock/mouvement?ingredientId=${ingredient.id}`"
            class="rounded-xl bg-degrade px-4 py-2.5 text-sm font-semibold text-on-pri transition-opacity hover:opacity-90"
          >
            Enregistrer un mouvement
          </NuxtLink>
          <NuxtLink
            :to="`/stock/mouvements?ingredientId=${ingredient.id}`"
            class="rounded-xl border border-line px-4 py-2.5 text-sm font-semibold text-ink transition-colors hover:border-pri hover:text-pri"
          >
            Voir l’historique
          </NuxtLink>
        </div>
      </section>

      <!-- Modification -->
      <section class="rounded-carte border border-line bg-card p-5 sm:p-7">
        <div class="mb-6 border-b border-line pb-5">
          <h2 class="text-lg font-bold text-head">
            Modifier l’ingrédient
          </h2>
          <p class="mt-1 text-sm text-mut">
            Pour changer la quantité en stock, enregistrez un mouvement.
          </p>
        </div>

        <form class="space-y-5" @submit.prevent="enregistrer">
          <div>
            <label for="nom" class="mb-2 block text-sm font-medium text-ink">
              Nom *
            </label>
            <input
              id="nom"
              v-model="formulaire.nom"
              required
              minlength="2"
              maxlength="80"
              class="w-full rounded-xl border border-line bg-bg px-4 py-3 text-ink outline-none focus:border-pri focus:ring-2 focus:ring-pri/20"
            />
          </div>

          <div class="grid grid-cols-1 gap-5 sm:grid-cols-2">
            <div>
              <label for="unite" class="mb-2 block text-sm font-medium text-ink">
                Unité *
              </label>
              <select
                id="unite"
                v-model="formulaire.unite"
                required
                class="w-full rounded-xl border border-line bg-bg px-4 py-3 text-ink outline-none focus:border-pri focus:ring-2 focus:ring-pri/20"
              >
                <option v-for="u in unites" :key="u.valeur" :value="u.valeur">{{ u.libelle }}</option>
              </select>
            </div>

            <div>
              <label for="fournisseur" class="mb-2 block text-sm font-medium text-ink">
                Fournisseur *
              </label>
              <select
                id="fournisseur"
                v-model="formulaire.fournisseurId"
                required
                class="w-full rounded-xl border border-line bg-bg px-4 py-3 text-ink outline-none focus:border-pri focus:ring-2 focus:ring-pri/20"
              >
                <option value="" disabled>Choisir un fournisseur</option>
                <option
                  v-for="fournisseur in fournisseurs"
                  :key="fournisseur.id"
                  :value="fournisseur.id"
                >
                  {{ fournisseur.nom }}
                </option>
              </select>
              <p v-if="erreurFournisseurs" class="mt-1 text-xs text-err">
                Les fournisseurs n’ont pas pu être chargés.
              </p>
            </div>
          </div>

          <div class="grid grid-cols-1 gap-5 sm:grid-cols-2">
            <div>
              <label for="seuil" class="mb-2 block text-sm font-medium text-ink">
                Seuil d’alerte *
              </label>
              <input
                id="seuil"
                v-model.number="formulaire.seuilAlerte"
                type="number"
                min="0"
                step="any"
                required
                class="w-full rounded-xl border border-line bg-bg px-4 py-3 text-ink outline-none focus:border-pri focus:ring-2 focus:ring-pri/20"
              />
            </div>

            <div>
              <label for="prix" class="mb-2 block text-sm font-medium text-ink">
                Prix unitaire ($) *
              </label>
              <input
                id="prix"
                v-model.number="formulaire.prixUnitaire"
                type="number"
                min="0"
                step="any"
                required
                class="w-full rounded-xl border border-line bg-bg px-4 py-3 text-ink outline-none focus:border-pri focus:ring-2 focus:ring-pri/20"
              />
            </div>
          </div>

          <div
            v-if="erreurFormulaire"
            class="rounded-xl border border-err/30 bg-err/5 px-4 py-3 text-sm text-err"
            role="alert"
          >
            {{ erreurFormulaire }}
          </div>

          <div class="flex flex-col-reverse justify-between gap-3 border-t border-line pt-5 sm:flex-row">
            <button
              type="button"
              class="rounded-xl border border-err/30 px-5 py-3 font-semibold text-err transition-colors hover:bg-err/5"
              @click="confirmationSuppression = true"
            >
              Supprimer l’ingrédient
            </button>

            <button
              type="submit"
              :disabled="enregistrement"
              class="rounded-xl bg-degrade px-5 py-3 font-semibold text-on-pri transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {{ enregistrement ? 'Enregistrement...' : 'Enregistrer les modifications' }}
            </button>
          </div>
        </form>
      </section>

      <!-- Confirmation de suppression -->
      <div
        v-if="confirmationSuppression"
        class="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
        @click.self="confirmationSuppression = false"
      >
        <section
          class="w-full max-w-md rounded-carte border border-line bg-card p-6 shadow-2xl"
          role="dialog"
          aria-modal="true"
          aria-labelledby="titre-suppression"
        >
          <h2 id="titre-suppression" class="text-lg font-bold text-head">
            Supprimer cet ingrédient ?
          </h2>
          <p class="mt-2 text-sm leading-6 text-mut">
            Cette action est définitive. Un ingrédient ayant des mouvements enregistrés ne pourra pas être supprimé.
          </p>

          <div class="mt-6 flex flex-col-reverse justify-end gap-3 sm:flex-row">
            <button
              type="button"
              :disabled="suppression"
              class="rounded-xl border border-line px-4 py-2.5 font-semibold text-ink"
              @click="confirmationSuppression = false"
            >
              Annuler
            </button>
            <button
              type="button"
              :disabled="suppression"
              class="rounded-xl bg-err px-4 py-2.5 font-semibold text-white disabled:opacity-50"
              @click="confirmerSuppression"
            >
              {{ suppression ? 'Suppression...' : 'Confirmer la suppression' }}
            </button>
          </div>
        </section>
      </div>
    </template>
  </main>
</template>
