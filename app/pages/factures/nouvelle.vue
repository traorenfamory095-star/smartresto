<script setup>
useHead({ title: 'Nouvelle facture' })

const router = useRouter()
const {
  listerFactures, listerCommandes, listerLignesCommande, creerFacture,
  calculerMontants, detailsErreurFacturation
} = useFactures()

const commandeId = ref('')
const lignes = ref([])
const remisePourcentage = ref(0)
const chargementLignes = ref(false)
const enregistrement = ref(false)
const erreur = ref('')
const TAUX_TAXE = 16

const { data: donneesInitiales, pending, error: erreurChargement } = await useAsyncData(
  'creation-facture',
  async () => {
    const [commandes, factures] = await Promise.all([
      listerCommandes({ statut: 'servie' }),
      listerFactures()
    ])
    return { commandes, factures }
  },
  { default: () => ({ commandes: [], factures: [] }) }
)

const commandesDisponibles = computed(() => {
  const commandesFacturees = new Set(donneesInitiales.value.factures.map(
    facture => String(facture.commandeId)
  ))
  return donneesInitiales.value.commandes.filter(
    commande => !commandesFacturees.has(String(commande.id))
  )
})

// Aperçu indicatif uniquement : l'API fixe les montants définitifs.
const montants = computed(() => calculerMontants(lignes.value, remisePourcentage.value, TAUX_TAXE))

let revision = 0
watch(commandeId, async nouvelId => {
  const actuelle = ++revision
  lignes.value = []
  erreur.value = ''
  chargementLignes.value = Boolean(nouvelId)
  if (!nouvelId) return

  try {
    const resultat = await listerLignesCommande(String(nouvelId))
    if (actuelle === revision) lignes.value = resultat
  } catch (e) {
    if (actuelle === revision) erreur.value = e.message
  } finally {
    if (actuelle === revision) chargementLignes.value = false
  }
})

async function genererFacture() {
  if (enregistrement.value) return
  erreur.value = ''
  if (!commandeId.value || !lignes.value.length) {
    erreur.value = 'Sélectionnez une commande contenant des lignes.'
    return
  }
  const remise = Number(remisePourcentage.value)
  if (remisePourcentage.value === '' || !Number.isFinite(remise) || remise < 0 || remise > 100) {
    erreur.value = 'La remise doit être comprise entre 0 et 100 %.'
    return
  }

  const selection = String(commandeId.value)
  enregistrement.value = true
  try {
    // Aucun numéro, montant calculé, statut ou horodatage n'est envoyé.
    const facture = await creerFacture({ commandeId: selection, remisePourcentage: remise })
    await router.push('/factures/' + facture.id)
  } catch (e) {
    const details = detailsErreurFacturation(e)
    if (details.factureCreee && details.factureId) {
      // Une facture à zéro existe déjà, même si sa clôture a échoué.
      await router.push('/factures/' + details.factureId)
      return
    }
    if (e.statut === null || e.statut === 409 || e.statut >= 500) {
      try {
        // Une réponse perdue n'autorise pas la refacturation de la même commande.
        const existantes = await listerFactures({ commandeId: selection })
        if (existantes.length) {
          await router.push('/factures/' + existantes[0].id)
          return
        }
      } catch { /* message initial conservé */ }
    }
    erreur.value = e.message || 'Impossible de générer la facture.'
  } finally {
    enregistrement.value = false
  }
}
</script>

<template>
  <section class="space-y-6">
    <NuxtLink
      to="/factures"
      class="inline-flex font-medium text-orange-600 hover:underline"
    >
      ← Retour aux factures
    </NuxtLink>

    <div>
      <h1 class="text-3xl font-bold">
        Nouvelle facture
      </h1>

      <p class="mt-2 text-gris">
        Générez une facture à partir d'une commande servie.
      </p>
    </div>

    <p
      v-if="pending"
      class="text-gris"
    >
      Chargement des commandes...
    </p>

    <div
      v-else-if="erreurChargement"
      class="rounded-lg border border-red-200 bg-red-50 p-4 text-red-700"
    >
      {{ erreurChargement.message }}
    </div>

    <template v-else>
      <div class="rounded-lg border border-bordure p-5">
        <div>
          <label
            for="commande"
            class="mb-2 block font-medium"
          >
            Commande servie
          </label>

          <select
            id="commande"
            v-model="commandeId"
            :disabled="enregistrement"
            class="w-full rounded-lg border border-bordure px-3 py-2"
          >
            <option value="">
              Sélectionner une commande
            </option>

            <option
              v-for="commande in commandesDisponibles"
              :key="commande.id"
              :value="String(commande.id)"
            >
              Commande #{{ commande.id }}
              — Table {{ commande.tableId }}
            </option>
          </select>
        </div>

        <p
          v-if="commandesDisponibles.length === 0"
          class="mt-3 text-sm text-gris"
        >
          Aucune commande servie disponible pour facturation.
        </p>
      </div>

      <p
        v-if="chargementLignes"
        class="text-gris"
      >
        Chargement des lignes de la commande...
      </p>

      <template v-if="commandeId && !chargementLignes">
        <div class="rounded-lg border border-bordure p-5">
          <h2 class="text-xl font-bold">
            Paramètres de facturation
          </h2>

          <div class="mt-4 grid gap-4 md:grid-cols-2">
            <div>
              <label
                for="numero"
                class="mb-2 block font-medium"
              >
                Numéro
              </label>

              <input
                id="numero"
                value="Attribué par le serveur"
                type="text"
                disabled
                class="w-full rounded-lg border border-bordure bg-gray-50 px-3 py-2"
              >
            </div>

            <div>
              <label
                for="remise"
                class="mb-2 block font-medium"
              >
                Remise (%)
              </label>

              <input
                id="remise"
                v-model.number="remisePourcentage"
                :disabled="enregistrement"
                type="number"
                min="0"
                max="100"
                step="0.01"
                class="w-full rounded-lg border border-bordure px-3 py-2"
              >
            </div>
          </div>
        </div>

        <!-- Lignes de commande -->
        <div>
          <h2 class="text-xl font-bold">
            Lignes de commande
          </h2>

          <div
            v-if="lignes.length > 0"
            class="mt-4 overflow-x-auto rounded-lg border border-bordure"
          >
            <table class="w-full">
              <thead class="bg-gray-50">
                <tr>
                  <th class="px-4 py-3 text-left">
                    Plat
                  </th>

                  <th class="px-4 py-3 text-left">
                    Quantité
                  </th>

                  <th class="px-4 py-3 text-left">
                    Prix unitaire
                  </th>

                  <th class="px-4 py-3 text-left">
                    Total
                  </th>
                </tr>
              </thead>

              <tbody>
                <tr
                  v-for="ligne in lignes"
                  :key="ligne.id"
                  class="border-t border-bordure"
                >
                  <td class="px-4 py-3">
                    Plat #{{ ligne.platId }}
                  </td>

                  <td class="px-4 py-3">
                    {{ ligne.quantite }}
                  </td>

                  <td class="px-4 py-3">
                    {{ formaterPrix(ligne.prixUnitaire) }}
                  </td>

                  <td class="px-4 py-3 font-medium">
                    {{
                      formaterPrix(
                        ligne.prixUnitaire *
                        ligne.quantite
                      )
                    }}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        <!-- Calculs -->
        <p class="text-sm text-gris">Aperçu indicatif : les montants définitifs sont calculés par le serveur.</p>
        <div class="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          <div class="rounded-lg border border-bordure p-4">
            <p class="text-sm text-gris">
              Sous-total
            </p>

            <p class="mt-1 text-xl font-bold">
              {{ formaterPrix(montants.sousTotal) }}
            </p>
          </div>

          <div class="rounded-lg border border-bordure p-4">
            <p class="text-sm text-gris">
              Remise
            </p>

            <p class="mt-1 text-xl font-bold">
              {{ formaterPrix(montants.remise) }}
            </p>
          </div>

          <div class="rounded-lg border border-bordure p-4">
            <p class="text-sm text-gris">
              Taxe ({{ TAUX_TAXE }} %)
            </p>

            <p class="mt-1 text-xl font-bold">
              {{ formaterPrix(montants.taxe) }}
            </p>
          </div>

          <div class="rounded-lg border border-bordure p-4">
            <p class="text-sm text-gris">
              Total
            </p>

            <p class="mt-1 text-xl font-bold">
              {{ formaterPrix(montants.total) }}
            </p>
          </div>
        </div>

        <p
          v-if="erreur"
          class="text-sm text-red-600"
        >
          {{ erreur }}
        </p>

        <button
          type="button"
          class="rounded-lg bg-orange-500 px-5 py-3 font-medium text-white disabled:cursor-not-allowed disabled:opacity-50"
          :disabled="
            enregistrement ||
            !commandeId ||
            lignes.length === 0
          "
          @click="genererFacture"
        >
          {{
            enregistrement
              ? 'Génération...'
              : 'Générer la facture'
          }}
        </button>
      </template>
    </template>
  </section>
</template>