<script setup>
definePageMeta({ key: route => route.path })
const route = useRoute()
const factureId = String(route.params.id)
const {
  obtenirFacture, listerPaiements, creerPaiement, cloturerFacture,
  detailsErreurFacturation, lireIntentionPaiement,
  memoriserIntentionPaiement, effacerIntentionPaiement
} = useFactures()

const { data: donnees, pending, error, refresh } = await useAsyncData(
  'facture-' + factureId,
  async () => {
    const [facture, paiements] = await Promise.all([
      obtenirFacture(factureId), listerPaiements(factureId)
    ])
    return { facture, paiements }
  },
  { default: () => ({ facture: null, paiements: [] }) }
)

const facture = computed(() => donnees.value?.facture ?? null)
const paiements = computed(() => donnees.value?.paiements ?? [])
// Ces valeurs proviennent du serveur, calculées par agrégation MongoDB.
const montantPaye = computed(() => facture.value?.montantPaye ?? 0)
const reste = computed(() => facture.value?.resteAPayer ?? 0)
const clotureEnCours = ref(false)
const erreurCloture = ref('')

async function synchroniserCloture() {
  if (clotureEnCours.value || enregistrementEnCours.value || !facture.value ||
      facture.value.statut !== 'emise' || reste.value > 0) return
  erreurCloture.value = ''
  clotureEnCours.value = true
  try {
    await cloturerFacture(factureId)
    await refresh()
  } catch (e) {
    erreurCloture.value = e.message || 'La clôture doit être reprise.'
    try { await refresh() } catch { /* message initial conservé */ }
  } finally {
    clotureEnCours.value = false
  }
}

const montantPaiement = ref('')
const modePaiement = ref('especes')
const intentionPaiement = ref(null)
const stockageIndisponible = ref(false)
const enregistrementEnCours = ref(false)
const erreurPaiement = ref('')
const messagePaiement = ref('')

function afficherIntention(intention) {
  intentionPaiement.value = intention
  if (intention) {
    montantPaiement.value = intention.montant
    modePaiement.value = intention.mode
  }
}

onMounted(() => {
  try {
    afficherIntention(lireIntentionPaiement(localStorage, factureId))
  } catch {
    stockageIndisponible.value = true
    erreurPaiement.value = 'Impossible de vérifier la dernière intention de paiement. Contactez le responsable de la caisse.'
  }
})

function confirmerIntention(intention) {
  // Effacement conditionnel : une ancienne réponse ne peut pas effacer une autre clé.
  effacerIntentionPaiement(localStorage, factureId, intention.cleIdempotence)
  intentionPaiement.value = null
  montantPaiement.value = ''
}

async function enregistrerPaiement() {
  if (enregistrementEnCours.value || clotureEnCours.value || stockageIndisponible.value || !facture.value) return
  erreurPaiement.value = ''
  messagePaiement.value = ''
  erreurCloture.value = ''

  // Toujours relire une éventuelle intention persistée avant de créer une clé.
  let intention = intentionPaiement.value
  try {
    const autre = lireIntentionPaiement(localStorage, factureId)
    if (autre && autre.cleIdempotence !== intention?.cleIdempotence) {
      afficherIntention(autre)
      erreurPaiement.value = 'Une opération précédente doit être vérifiée. Cliquez sur Réessayer ce paiement.'
      return
    }
    if (!intention) {
      const montant = Number(montantPaiement.value)
      if (!Number.isFinite(montant) || montant <= 0 || Math.round(montant * 100) / 100 !== montant) {
        erreurPaiement.value = 'Indiquez un montant positif avec deux décimales au maximum.'
        return
      }
      if (facture.value.statut !== 'emise' || facture.value.clotureEnAttente || montant > reste.value) {
        erreurPaiement.value = 'Le paiement dépasse le solde ou la facture ne peut plus recevoir de paiement.'
        return
      }
      intention = memoriserIntentionPaiement(localStorage, factureId, montant, modePaiement.value)
      if (intention.montant !== montant || intention.mode !== modePaiement.value) {
        afficherIntention(intention)
        erreurPaiement.value = 'Une opération précédente doit être vérifiée. Réessayez cette même opération.'
        return
      }
      afficherIntention(intention)
    }
  } catch {
    erreurPaiement.value = 'Impossible de sauvegarder une clé de paiement sûre. Aucun nouveau paiement envoyé.'
    stockageIndisponible.value = true
    return
  }

  enregistrementEnCours.value = true
  try {
    // Même après une coupure réseau, le même corps et la même clé sont rejoués.
    await creerPaiement(intention)
    messagePaiement.value = 'Paiement confirmé.'
    try {
      confirmerIntention(intention)
    } catch {
      erreurPaiement.value = 'Paiement confirmé ; la clé locale reste conservée. Ne créez pas un nouveau paiement.'
    }
    try { await refresh() } catch {
      erreurPaiement.value = 'Paiement confirmé. Actualisez la page pour vérifier le nouveau solde.'
    }
  } catch (e) {
    const details = detailsErreurFacturation(e)
    if (details.paiementEnregistre) {
      try { confirmerIntention(intention) } catch {
        // La clé conservée permet une répétition sans doublon.
      }
      erreurPaiement.value = 'Paiement enregistré. N’encaissez pas une deuxième fois ; reprenez la clôture si nécessaire.'
    } else if (e.statut === 400 || (e.statut === 409 && [
      'Le montant dépasse le reste à payer',
      'Cette facture ne peut plus recevoir de paiement'
    ].includes(e.message))) {
      // Refus explicite avant toute insertion. Une nouvelle intention peut être saisie.
      try { confirmerIntention(intention) } catch { /* conserver la clé en cas de doute */ }
      erreurPaiement.value = e.message
    } else {
      // 401, 403, 404, conflit de verrou ou panne réseau : garder l'intention.
      erreurPaiement.value = (e.message || 'Paiement non confirmé.') +
        ' Vérifiez ou réessayez cette même opération, sans créer un nouveau paiement.'
    }
    try { await refresh() } catch { /* erreur de paiement conservée */ }
  } finally {
    enregistrementEnCours.value = false
  }
}

function libelleStatut(statut) {
  return ({ emise: 'Émise', payee: 'Payée', annulee: 'Annulée' })[statut] ?? statut
}

function libelleModePaiement(mode) {
  return ({ especes: 'Espèces', mobile_money: 'Mobile Money', carte: 'Carte' })[mode] ?? mode
}

function imprimerFacture() { window.print() }
useHead(() => ({ title: facture.value ? 'Facture ' + facture.value.numero : 'Détail facture' }))
</script>

<template>
  <section
    class="
      space-y-6
      print:fixed
      print:inset-0
      print:z-[9999]
      print:m-0
      print:w-full
      print:space-y-3
      print:bg-white
      print:p-6
      print:text-black
    "
  >
    <!-- Retour -->
    <NuxtLink
      to="/factures"
      class="
        inline-flex
        font-medium
        text-orange-600
        hover:underline
        print:hidden
      "
    >
      ← Retour aux factures
    </NuxtLink>

    <!-- Chargement -->
    <p
      v-if="pending"
      class="text-gris"
    >
      Chargement de la facture...
    </p>

    <!-- Erreur -->
    <div
      v-else-if="error"
      class="
        rounded-lg
        border
        border-red-200
        bg-red-50
        p-4
        print:hidden
      "
    >
      <p class="font-medium text-red-700">
        Impossible de charger cette facture.
      </p>

      <p class="mt-1 text-sm text-red-600">
        {{ error.message }}
      </p>

      <button
        type="button"
        class="
          mt-3
          rounded-lg
          border
          px-4
          py-2
        "
        @click="refresh"
      >
        Réessayer
      </button>
    </div>

    <!-- Facture -->
    <template v-else-if="facture">
      <!-- En-tête facture -->
      <div
        class="
          flex
          flex-col
          gap-4
          sm:flex-row
          sm:items-start
          sm:justify-between
          print:flex-row
          print:items-start
          print:justify-between
          print:gap-2
          print:[break-inside:avoid]
        "
      >
        <div>
          <p
            class="
              text-sm
              text-gris
              print:text-xs
              print:text-gray-600
            "
          >
            Facture
          </p>

          <h1
            class="
              text-3xl
              font-bold
              print:text-2xl
            "
          >
            {{ facture.numero }}
          </h1>

          <p
            class="
              mt-2
              text-gris
              print:mt-1
              print:text-sm
              print:text-gray-600
            "
          >
            Commande #{{ facture.commandeId }}
          </p>

          <p
            class="
              mt-1
              text-sm
              text-gris
              print:text-xs
              print:text-gray-600
            "
          >
            Date :
            {{ formaterDate(facture.creeLe) }}
          </p>
        </div>

        <!-- Statut + actions -->
        <div
          class="
            flex
            flex-wrap
            items-center
            gap-3
            print:gap-2
          "
        >
          <span
            class="
              rounded-full
              px-3
              py-1
              text-sm
              font-medium
              print:border
              print:border-gray-300
              print:bg-white
              print:px-2
              print:py-1
              print:text-xs
              print:text-black
            "
            :class="{
              'bg-green-100 text-green-700':
                facture.statut === 'payee',

              'bg-orange-100 text-orange-700':
                facture.statut === 'emise',

              'bg-red-100 text-red-700':
                facture.statut === 'annulee',
            }"
          >
            {{ libelleStatut(facture.statut) }}
          </span>

          <button
            type="button"
            class="
              rounded-lg
              bg-orange-500
              px-4
              py-2
              font-medium
              text-white
              hover:bg-orange-600
              print:hidden
            "
            @click="imprimerFacture"
          >
            Imprimer
          </button>

          <button
            v-if="facture.statut === 'payee'"
            type="button"
            disabled
            title="Annulation non disponible : règle de remboursement à valider"
            class="rounded-lg border border-bordure px-4 py-2 font-medium opacity-50 cursor-not-allowed print:hidden"
          >
            Annulation indisponible
          </button>

          <button
            v-if="facture.statut === 'emise' && reste === 0 && !intentionPaiement"
            type="button"
            :disabled="clotureEnCours || enregistrementEnCours"
            class="
              rounded-lg
              border
              border-orange-600
              px-4
              py-2
              font-medium
              text-orange-600
              transition
              hover:bg-orange-50
              disabled:cursor-not-allowed
              disabled:opacity-50
              print:hidden
            "
            @click="synchroniserCloture"
          >
            {{
              clotureEnCours
                ? 'Synchronisation...'
                : 'Réessayer la clôture'
            }}
          </button>

          <p
            v-if="erreurCloture"
            class="text-sm text-red-600 print:hidden"
          >
            {{ erreurCloture }}
          </p>
        </div>
      </div>

      <p v-if="facture.clotureEnAttente" class="rounded-lg border border-orange-300 p-3 text-orange-700 print:hidden">
        Facture soldée : clôture à reprendre. Ne pas ajouter de paiement.
      </p>
      <p v-if="erreurPaiement" role="alert" class="rounded-lg border border-red-200 p-3 text-red-600 print:hidden">
        {{ erreurPaiement }}
      </p>
      <p v-if="messagePaiement" role="status" class="text-sm text-green-600 print:hidden">
        {{ messagePaiement }}
      </p>

      <!-- Montants facture -->
      <div
        class="
          grid
          gap-4
          md:grid-cols-2
          lg:grid-cols-4
          print:grid-cols-4
          print:gap-2
          print:[break-inside:avoid]
        "
      >
        <!-- Sous-total -->
        <div
          class="
            rounded-lg
            border
            border-bordure
            p-4
            print:rounded-none
            print:border-gray-300
            print:p-2
          "
        >
          <p
            class="
              text-sm
              text-gris
              print:text-xs
              print:text-gray-600
            "
          >
            Sous-total
          </p>

          <p
            class="
              mt-1
              text-xl
              font-bold
              print:text-base
            "
          >
            {{ formaterPrix(facture.sousTotal) }}
          </p>
        </div>

        <!-- Remise -->
        <div
          class="
            rounded-lg
            border
            border-bordure
            p-4
            print:rounded-none
            print:border-gray-300
            print:p-2
          "
        >
          <p
            class="
              text-sm
              text-gris
              print:text-xs
              print:text-gray-600
            "
          >
            Remise
          </p>

          <p
            class="
              mt-1
              text-xl
              font-bold
              print:text-base
            "
          >
            {{ formaterPrix(facture.remise) }}
          </p>
        </div>

        <!-- Taxe -->
        <div
          class="
            rounded-lg
            border
            border-bordure
            p-4
            print:rounded-none
            print:border-gray-300
            print:p-2
          "
        >
          <p
            class="
              text-sm
              text-gris
              print:text-xs
              print:text-gray-600
            "
          >
            Taxe
          </p>

          <p
            class="
              mt-1
              text-xl
              font-bold
              print:text-base
            "
          >
            {{ formaterPrix(facture.taxe) }}
          </p>
        </div>

        <!-- Total -->
        <div
          class="
            rounded-lg
            border
            border-bordure
            p-4
            print:rounded-none
            print:border-gray-300
            print:p-2
          "
        >
          <p
            class="
              text-sm
              text-gris
              print:text-xs
              print:text-gray-600
            "
          >
            Total
          </p>

          <p
            class="
              mt-1
              text-xl
              font-bold
              print:text-base
            "
          >
            {{ formaterPrix(facture.total) }}
          </p>
        </div>
      </div>

      <!-- Synthèse paiement -->
      <div
        class="
          grid
          gap-4
          md:grid-cols-3
          print:grid-cols-3
          print:gap-2
          print:[break-inside:avoid]
        "
      >
        <!-- Total facture -->
        <div
          class="
            rounded-lg
            border
            border-bordure
            p-4
            print:rounded-none
            print:border-gray-300
            print:p-2
          "
        >
          <p
            class="
              text-sm
              text-gris
              print:text-xs
              print:text-gray-600
            "
          >
            Total facture
          </p>

          <p
            class="
              mt-1
              text-xl
              font-bold
              print:text-base
            "
          >
            {{ formaterPrix(facture.total) }}
          </p>
        </div>

        <!-- Montant payé -->
        <div
          class="
            rounded-lg
            border
            border-bordure
            p-4
            print:rounded-none
            print:border-gray-300
            print:p-2
          "
        >
          <p
            class="
              text-sm
              text-gris
              print:text-xs
              print:text-gray-600
            "
          >
            Montant payé
          </p>

          <p
            class="
              mt-1
              text-xl
              font-bold
              print:text-base
            "
          >
            {{ formaterPrix(montantPaye) }}
          </p>
        </div>

        <!-- Reste -->
        <div
          class="
            rounded-lg
            border
            border-bordure
            p-4
            print:rounded-none
            print:border-gray-300
            print:p-2
          "
        >
          <p
            class="
              text-sm
              text-gris
              print:text-xs
              print:text-gray-600
            "
          >
            Reste à payer
          </p>

          <p
            class="
              mt-1
              text-xl
              font-bold
              print:text-base
            "
          >
            {{ formaterPrix(reste) }}
          </p>
        </div>
      </div>

      <!-- Formulaire paiement -->
      <div
        v-if="intentionPaiement || (facture.statut === 'emise' && reste > 0 && !facture.clotureEnAttente)"
        class="
          rounded-lg
          border
          border-bordure
          p-5
          print:hidden
        "
      >
        <h2 class="text-xl font-bold">
          Enregistrer un paiement
        </h2>

        <div
          class="
            mt-4
            grid
            gap-4
            md:grid-cols-2
          "
        >
          <!-- Montant -->
          <div>
            <label
              for="montant"
              class="mb-2 block font-medium"
            >
              Montant
            </label>

            <input
              id="montant"
              v-model="montantPaiement"
              :disabled="!!intentionPaiement || enregistrementEnCours || stockageIndisponible"
              type="number"
              min="0.01"
              :max="reste"
              step="0.01"
              placeholder="0.00"
              class="
                w-full
                rounded-lg
                border
                border-bordure
                px-3
                py-2
              "
            >
          </div>

          <!-- Mode -->
          <div>
            <label
              for="mode"
              class="mb-2 block font-medium"
            >
              Mode de paiement
            </label>

       
            <select
              id="mode"
              v-model="modePaiement"
              :disabled="!!intentionPaiement || enregistrementEnCours || stockageIndisponible"
              class="
                w-full
                rounded-lg
                border
                border-line
                bg-card
                px-3
                py-2
                text-ink
                outline-none
                transition
                focus:border-pri
                focus:ring-2
                focus:ring-pri/30
              "
            >
              <option
                value="especes"
                class="bg-card text-ink"
              >
                Espèces
              </option>

              <option
                value="mobile_money"
                class="bg-card text-ink"
              >
                Mobile Money
              </option>

              <option
                value="carte"
                class="bg-card text-ink"
              >
                Carte
              </option>
            </select>
          </div>
        </div>

        <p v-if="intentionPaiement" class="mt-3 text-sm text-orange-600">
          Opération à confirmer : le montant et le mode sont conservés. Réessayer ne créera pas de second paiement pour la même clé.
        </p>

        <!-- Bouton paiement -->
        <button
          type="button"
          class="
            mt-4
            rounded-lg
            bg-orange-500
            px-4
            py-2
            font-medium
            text-white
            disabled:cursor-not-allowed
            disabled:opacity-50
          "
          :disabled="enregistrementEnCours || clotureEnCours || stockageIndisponible"
          @click="enregistrerPaiement"
        >
          {{
            enregistrementEnCours
              ? 'Enregistrement...'
              : (intentionPaiement ? 'Réessayer ce paiement' : 'Enregistrer le paiement')
          }}
        </button>
      </div>

      <!-- Paiements -->
      <div
        class="
          print:[break-inside:avoid]
        "
      >
        <h2
          class="
            text-xl
            font-bold
            print:text-base
          "
        >
          Paiements
        </h2>

        <!-- Aucun paiement -->
        <p
          v-if="paiements.length === 0"
          class="
            mt-4
            text-gris
            print:mt-2
            print:text-sm
            print:text-gray-600
          "
        >
          Aucun paiement enregistré pour cette facture.
        </p>

        <!-- Tableau paiements -->
        <div
          v-else
          class="
            mt-4
            overflow-x-auto
            rounded-lg
            border
            border-bordure
            print:mt-2
            print:overflow-visible
            print:rounded-none
            print:border-gray-300
          "
        >
          <table class="w-full">
            <thead
              class="
                bg-soft
                text-ink
                print:bg-white
                print:text-black
              "
            >
              <tr>
                <th
                  class="
                    px-4
                    py-3
                    text-left
                    print:px-2
                    print:py-1
                    print:text-xs
                  "
                >
                  Date
                </th>

                <th
                  class="
                    px-4
                    py-3
                    text-left
                    print:px-2
                    print:py-1
                    print:text-xs
                  "
                >
                  Mode
                </th>

                <th
                  class="
                    px-4
                    py-3
                    text-left
                    print:px-2
                    print:py-1
                    print:text-xs
                  "
                >
                  Montant
                </th>
              </tr>
            </thead>

            <tbody>
              <tr
                v-for="paiement in paiements"
                :key="paiement.id"
                class="
                  border-t
                  border-bordure
                  print:border-gray-300
                "
              >
                <td
                  class="
                    px-4
                    py-3
                    print:px-2
                    print:py-1
                    print:text-xs
                  "
                >
                  {{ formaterDate(paiement.date) }}
                </td>

                <td
                  class="
                    px-4
                    py-3
                    print:px-2
                    print:py-1
                    print:text-xs
                  "
                >
                  {{
                    libelleModePaiement(
                      paiement.mode
                    )
                  }}
                </td>

                <td
                  class="
                    px-4
                    py-3
                    font-medium
                    print:px-2
                    print:py-1
                    print:text-xs
                  "
                >
                  {{
                    formaterPrix(
                      paiement.montant
                    )
                  }}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <!-- Bas de facture uniquement à l'impression -->
      <div
        class="
          hidden
          border-t
          border-gray-300
          pt-3
          text-center
          text-xs
          text-gray-500
          print:block
          print:[break-inside:avoid]
        "
      >
        SmartResto — Facture {{ facture.numero }}
      </div>
    </template>
  </section>
</template>