<script setup>
const route = useRoute()
const router = useRouter()
const { succes, erreur } = useNotifier()
const { utilisateur } = useAuth()
const { lireEmploye, modifierEmploye, supprimerEmploye } = usePersonnel()

// Les identifiants MongoDB sont du texte : jamais de Number().
const id = String(route.params.id)

const employe = ref(null)
const chargement = ref(true)
const erreurChargement = ref('')
const form = reactive({ nom: '', email: '', role: 'serveur', actif: true })
const nouveauMotDePasse = ref('')
const erreursChamps = ref({})
const enregistrement = ref(false)
const confirmerSuppression = ref(false)
const suppressionEnCours = ref(false)
const alerteSuppression = ref('')

const champ =
  'h-12 w-full min-w-0 rounded-xl border border-white/[0.13] bg-[#0e0e0e] px-3.5 text-sm text-white outline-none transition [color-scheme:dark] placeholder:text-neutral-600 focus:border-orange-500 focus:ring-2 focus:ring-orange-500/20 disabled:opacity-50'
const btnPrimaire =
  'inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl bg-gradient-to-br from-[#ff8a00] to-[#f15a00] px-5 text-sm font-semibold text-white transition hover:brightness-110 focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-400 disabled:opacity-50'

const estAdmin = computed(() => utilisateur.value?.role === 'admin')
const estMoi = computed(() => employe.value?.id === utilisateur.value?.id)
// Un gérant ne peut pas modifier un administrateur (le serveur le refuse aussi).
const lectureSeule = computed(() => employe.value?.role === 'admin' && !estAdmin.value)
const roles = computed(() => rolesAttribuables(utilisateur.value?.role))

watch([form, nouveauMotDePasse], () => { erreursChamps.value = {} }, { deep: true })

async function charger() {
  chargement.value = true
  erreurChargement.value = ''
  try {
    const donnees = await lireEmploye(id)
    employe.value = donnees
    Object.assign(form, { nom: donnees.nom, email: donnees.email, role: donnees.role, actif: donnees.actif })
  } catch (e) {
    erreurChargement.value = e.statut === 404 ? 'Cet employé n’existe pas ou a été supprimé.' : e.message
  } finally {
    chargement.value = false
  }
}

async function enregistrer() {
  if (enregistrement.value || lectureSeule.value) return

  const erreurs = validerEmploye({ ...form, motDePasse: nouveauMotDePasse.value })
  erreursChamps.value = erreurs
  if (Object.keys(erreurs).length) return

  enregistrement.value = true
  try {
    const donnees = {
      nom: form.nom.trim(),
      email: form.email.trim().toLowerCase(),
      role: form.role,
      actif: form.actif
    }
    if (nouveauMotDePasse.value) donnees.motDePasse = nouveauMotDePasse.value
    employe.value = await modifierEmploye(id, donnees)
    nouveauMotDePasse.value = ''
    succes('Employé mis à jour')
  } catch (e) {
    const champs = erreursChampsApi(e)
    if (Object.keys(champs).length) erreursChamps.value = champs
    else erreur(e.message)
  } finally {
    enregistrement.value = false
  }
}

async function supprimer() {
  if (suppressionEnCours.value) return
  suppressionEnCours.value = true
  alerteSuppression.value = ''
  try {
    await supprimerEmploye(id)
    succes('Employé supprimé')
    await router.push('/personnel')
  } catch (e) {
    // 409 si l'employé a déjà servi des commandes : le message demande de le désactiver.
    alerteSuppression.value = e.message
    confirmerSuppression.value = false
  } finally {
    suppressionEnCours.value = false
  }
}

onMounted(charger)
</script>

<template>
  <main class="mx-auto max-w-3xl space-y-5">
    <h1 class="sr-only">Modifier un employé</h1>

    <NuxtLink to="/personnel" class="inline-block rounded-md text-xs text-neutral-400 transition hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-400">
      ← Retour au personnel
    </NuxtLink>

    <p v-if="chargement" class="py-12 text-center text-sm text-neutral-400" role="status">Chargement de l’employé…</p>

    <div v-else-if="erreurChargement" class="rounded-xl border border-red-500/25 bg-red-500/10 px-4 py-4 text-sm text-red-300" role="alert">
      <p class="font-semibold">Impossible d’afficher cet employé.</p>
      <p class="mt-1 text-neutral-400">{{ erreurChargement }}</p>
      <button type="button" class="mt-3 rounded-lg bg-white/10 px-4 py-2 text-xs font-semibold text-white transition hover:bg-white/20" @click="charger">Réessayer</button>
    </div>

    <template v-else-if="employe">
      <form class="space-y-5 rounded-[20px] border border-white/[0.13] bg-[#141414]/80 p-5" novalidate @submit.prevent="enregistrer">
        <header>
          <h2 class="text-sm font-semibold text-white">{{ employe.nom }}</h2>
          <p class="mt-0.5 text-xs text-neutral-500">{{ employe.email }}</p>
        </header>

        <p v-if="lectureSeule" class="rounded-xl border border-orange-500/30 bg-orange-500/[0.08] px-4 py-3 text-xs text-orange-300" role="status">
          Seul un administrateur peut modifier un administrateur.
        </p>
        <p v-else-if="estMoi" class="rounded-xl border border-white/[0.13] px-4 py-3 text-xs text-neutral-400" role="status">
          Vous ne pouvez pas vous désactiver ni changer votre propre rôle.
        </p>

        <fieldset :disabled="lectureSeule" class="space-y-4">
          <div>
            <label for="emp-nom" class="mb-1.5 block text-xs font-semibold text-neutral-300">Nom complet</label>
            <input id="emp-nom" v-model="form.nom" type="text" autocomplete="name" :class="champ" :aria-invalid="Boolean(erreursChamps.nom)" :aria-describedby="erreursChamps.nom ? 'err-nom' : undefined" />
            <p v-if="erreursChamps.nom" id="err-nom" class="mt-1 text-xs text-red-400" role="alert">{{ erreursChamps.nom }}</p>
          </div>

          <div>
            <label for="emp-email" class="mb-1.5 block text-xs font-semibold text-neutral-300">Adresse e-mail</label>
            <input id="emp-email" v-model="form.email" type="email" autocomplete="email" :class="champ" :aria-invalid="Boolean(erreursChamps.email)" :aria-describedby="erreursChamps.email ? 'err-email' : undefined" />
            <p v-if="erreursChamps.email" id="err-email" class="mt-1 text-xs text-red-400" role="alert">{{ erreursChamps.email }}</p>
          </div>

          <div>
            <label for="emp-role" class="mb-1.5 block text-xs font-semibold text-neutral-300">Rôle</label>
            <select id="emp-role" v-model="form.role" :disabled="estMoi" :class="champ" :aria-invalid="Boolean(erreursChamps.role)" :aria-describedby="erreursChamps.role ? 'err-role' : undefined">
              <option v-for="r in roles" :key="r.valeur" :value="r.valeur">{{ r.libelle }}</option>
            </select>
            <p v-if="erreursChamps.role" id="err-role" class="mt-1 text-xs text-red-400" role="alert">{{ erreursChamps.role }}</p>
          </div>

          <div>
            <label for="emp-mdp" class="mb-1.5 block text-xs font-semibold text-neutral-300">Nouveau mot de passe</label>
            <input id="emp-mdp" v-model="nouveauMotDePasse" type="password" autocomplete="new-password" placeholder="Laisser vide pour ne pas le changer" :class="champ" :aria-invalid="Boolean(erreursChamps.motDePasse)" :aria-describedby="erreursChamps.motDePasse ? 'err-mdp' : undefined" />
            <p v-if="erreursChamps.motDePasse" id="err-mdp" class="mt-1 text-xs text-red-400" role="alert">{{ erreursChamps.motDePasse }}</p>
          </div>

          <label class="flex items-center gap-2.5 text-sm text-neutral-300">
            <input v-model="form.actif" type="checkbox" :disabled="estMoi" class="h-4 w-4 accent-orange-500" />
            Compte actif
          </label>
        </fieldset>

        <div class="flex flex-wrap items-center gap-3">
          <button type="submit" :class="btnPrimaire" :disabled="enregistrement || lectureSeule">
            {{ enregistrement ? 'Enregistrement…' : 'Enregistrer' }}
          </button>
          <NuxtLink to="/personnel" class="rounded-md text-sm text-neutral-400 transition hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-400">Annuler</NuxtLink>
        </div>
      </form>

      <section v-if="estAdmin && !estMoi" class="space-y-3 rounded-[20px] border border-red-500/20 bg-red-500/[0.04] p-5">
        <h2 class="text-sm font-semibold text-red-300">Supprimer cet employé</h2>
        <p class="text-xs text-neutral-400">Impossible si l’employé a déjà servi des commandes : désactivez alors son compte.</p>

        <p v-if="alerteSuppression" class="rounded-xl border border-red-500/30 bg-red-500/[0.08] px-4 py-3 text-xs text-red-300" role="alert">{{ alerteSuppression }}</p>

        <button v-if="!confirmerSuppression" type="button" class="rounded-lg bg-white/10 px-4 py-2 text-xs font-semibold text-white transition hover:bg-white/20 focus:outline-none focus-visible:ring-2 focus-visible:ring-red-400" @click="confirmerSuppression = true">
          Supprimer l’employé
        </button>
        <div v-else class="flex flex-wrap items-center gap-3">
          <button type="button" class="rounded-lg bg-red-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-red-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-red-400 disabled:opacity-50" :disabled="suppressionEnCours" @click="supprimer">
            {{ suppressionEnCours ? 'Suppression…' : 'Confirmer la suppression' }}
          </button>
          <button type="button" class="rounded-md text-xs text-neutral-400 transition hover:text-white" @click="confirmerSuppression = false">Annuler</button>
        </div>
      </section>
    </template>
  </main>
</template>