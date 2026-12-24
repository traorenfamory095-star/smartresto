<script setup>
import { computed, reactive, ref, watch } from 'vue'

useHead({ title: 'Historique des mouvements | SmartResto' })

const PAR_PAGE = 50

const route = useRoute()
const { listerMouvements, listerIngredients } = useStock()

// Deux chargements indépendants, en parallèle.
const [historique, stock] = await Promise.all([
  useAsyncData('stock-mouvements', listerMouvements, { default: () => [] }),
  useAsyncData('stock-mouvements-ingredients', listerIngredients, { default: () => [] }),
])
const { data: mouvements, pending, error, refresh } = historique
const ingredients = computed(() => stock.data.value ?? [])
const ingredientParId = computed(() => new Map(ingredients.value.map((i) => [i.id, i])))

const VIDE = { ingredientId: '', type: '', du: '', au: '', motif: '' }
const filtres = reactive({ ...VIDE })
const nombreAffiche = ref(PAR_PAGE)

// Lien « Voir l’historique » d'un ingrédient : /stock/mouvements?ingredientId=...
watch(
  () => route.query.ingredientId,
  (id) => { filtres.ingredientId = id ? String(id) : '' },
  { immediate: true },
)
watch(filtres, () => { nombreAffiche.value = PAR_PAGE })

const filtresActifs = computed(() => Object.values(filtres).some(Boolean))
const resultats = computed(() => filtrerMouvements(mouvements.value ?? [], filtres))
const lignes = computed(() =>
  resultats.value.slice(0, nombreAffiche.value).map((m) => ({
    ...m,
    ingredient: ingredientParId.value.get(m.ingredientId),
    variation: variationMouvement(m),
  })),
)

const TONS = { entree: 'succes', sortie: 'erreur', ajustement: 'accent' }

const reinitialiser = () => Object.assign(filtres, VIDE)
const reessayer = () => Promise.all([refresh(), stock.refresh()])
</script>

<template>
  <main class="min-h-screen space-y-6 bg-bg p-4 text-ink sm:p-6">
    <header class="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
      <div>
        <p class="mt-2 text-sm text-mut">
          Administration / Stock
        </p>
        <h1 class="text-2xl font-bold tracking-tight text-head sm:text-3xl">
          Historique des mouvements
        </h1>
        <p class="mt-2 text-sm text-mut">
          Toutes les entrées, sorties et ajustements, du plus récent au plus ancien.
        </p>
      </div>

      <NuxtLink
        :to="{ path: '/stock/mouvement', query: filtres.ingredientId ? { ingredientId: filtres.ingredientId } : {} }"
        class="inline-flex items-center justify-center gap-2 self-start rounded-xl bg-degrade px-4 py-3 font-semibold text-on-pri transition-opacity hover:opacity-90"
      >
        <span class="text-lg" aria-hidden="true">+</span>
        Nouveau mouvement
      </NuxtLink>
    </header>

    <nav class="flex flex-wrap gap-2 border-b border-line pb-3" aria-label="Pages du stock">
      <NuxtLink
        to="/stock"
        class="rounded-xl border border-line bg-card px-4 py-2 text-sm font-medium text-mut transition-colors hover:text-pri"
      >
        État du stock
      </NuxtLink>
      <NuxtLink
        to="/stock/mouvements"
        class="rounded-xl bg-degrade px-4 py-2 text-sm font-semibold text-on-pri"
      >
        Historique des mouvements
      </NuxtLink>
    </nav>

    <form
      class="grid grid-cols-1 gap-4 rounded-carte border border-line bg-card p-4 sm:grid-cols-2 sm:p-5 xl:grid-cols-5"
      role="search"
      @submit.prevent
    >
      <UiChamp v-model="filtres.ingredientId" label="Ingrédient" as="select">
        <option value="">Tous les ingrédients</option>
        <option v-for="i in ingredients" :key="i.id" :value="i.id">{{ i.nom }}</option>
      </UiChamp>
      <UiChamp v-model="filtres.type" label="Type" as="select">
        <option value="">Tous les types</option>
        <option v-for="t in TYPES_MOUVEMENT" :key="t.valeur" :value="t.valeur">{{ t.libelle }}</option>
      </UiChamp>
      <UiChamp v-model="filtres.du" label="Du" type="date" />
      <UiChamp v-model="filtres.au" label="Au" type="date" />
      <UiChamp v-model="filtres.motif" label="Motif" type="search" placeholder="Ex. : livraison" />
    </form>

    <section class="overflow-hidden rounded-carte border border-line bg-card">
      <UiEtat
        :chargement="pending"
        :erreur="error"
        :vide="!resultats.length && !filtresActifs"
        message-vide="Aucun mouvement de stock pour le moment."
        @reessayer="reessayer"
      >
        <div class="overflow-x-auto">
          <table class="w-full min-w-[720px] text-left text-sm">
            <caption class="sr-only">Historique des mouvements de stock</caption>
            <thead class="border-b border-line bg-soft">
              <tr>
                <th scope="col" class="px-5 py-4 font-semibold text-mut">Date</th>
                <th scope="col" class="px-5 py-4 font-semibold text-mut">Ingrédient</th>
                <th scope="col" class="px-5 py-4 font-semibold text-mut">Type</th>
                <th scope="col" class="px-5 py-4 text-right font-semibold text-mut">Variation</th>
                <th scope="col" class="px-5 py-4 font-semibold text-mut">Motif</th>
              </tr>
            </thead>

            <tbody class="divide-y divide-line">
              <tr v-for="m in lignes" :key="m.id" class="transition-colors hover:bg-soft/60">
                <td class="whitespace-nowrap px-5 py-4">
                  {{ formaterDate(m.date) }}
                  <span class="ml-1 text-xs text-mut">{{ formaterHeure(m.date) }}</span>
                </td>
                <td class="px-5 py-4">
                  <NuxtLink
                    v-if="m.ingredient"
                    :to="`/stock/${m.ingredientId}`"
                    class="font-semibold text-head transition-colors hover:text-pri"
                  >
                    {{ m.ingredient.nom }}
                  </NuxtLink>
                  <span v-else class="text-mut">Ingrédient inconnu</span>
                </td>
                <td class="px-5 py-4">
                  <UiBadge :ton="TONS[m.type]">{{ libelleMouvement(m.type) }}</UiBadge>
                </td>
                <td
                  class="whitespace-nowrap px-5 py-4 text-right font-semibold"
                  :class="m.variation > 0 ? 'text-ok' : 'text-err'"
                >
                  {{ m.variation > 0 ? '+' : '' }}{{ formaterQuantite(m.variation) }}
                  <span class="font-normal text-mut">{{ m.ingredient?.unite }}</span>
                </td>
                <td class="px-5 py-4 text-mut">{{ m.motif || '—' }}</td>
              </tr>

              <tr v-if="!resultats.length">
                <td colspan="5" class="px-5 py-12 text-center text-mut">
                  Aucun mouvement ne correspond à ces filtres.
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <div
          class="flex flex-wrap items-center justify-between gap-3 border-t border-line px-5 py-4 text-sm text-mut"
          aria-live="polite"
        >
          <span>{{ lignes.length }} sur {{ resultats.length }} mouvement{{ resultats.length > 1 ? 's' : '' }}</span>
          <span class="flex flex-wrap gap-2">
            <UiBouton v-if="filtresActifs" variante="discret" taille="sm" @click="reinitialiser">
              Effacer les filtres
            </UiBouton>
            <UiBouton
              v-if="lignes.length < resultats.length"
              variante="secondaire"
              taille="sm"
              @click="nombreAffiche += PAR_PAGE"
            >
              Afficher plus
            </UiBouton>
          </span>
        </div>
      </UiEtat>
    </section>
  </main>
</template>
