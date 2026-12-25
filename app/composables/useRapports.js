import { ref, computed, watch } from 'vue'

export function useRapports() {
  const api = useApi()

  const periode = ref('30jours')
  const dateDebut = ref('')
  const dateFin = ref('')

  const chargement = ref(false)
  const erreur = ref(null)

  const ventesParJour = ref([])
  const platsPopulaires = ref([])
  const resumeJour = ref({
    chiffreAffaires: 0,
    nombreCommandes: 0,
    panierMoyen: 0,
    nombreCouverts: 0
  })
  const modesPaiementApi = ref({
    especes: 0,
    mobile_money: 0,
    carte: 0
  })
  const categoriesApi = ref([])
  const serveursApi = ref([])

  // Formate une date en YYYY-MM-DD selon l'heure locale (évite le décalage UTC entre 00h et 02h à Goma)
  const versDateLocale = (d) => {
    const annee = d.getFullYear()
    const mois = String(d.getMonth() + 1).padStart(2, '0')
    const jour = String(d.getDate()).padStart(2, '0')
    return `${annee}-${mois}-${jour}`
  }

  // Parse un YYYY-MM-DD en heure locale pour éviter le décalage d'affichage
  const parserDateLocale = (dateStr) => {
    if (!dateStr) return new Date(NaN)
    const [annee, mois, jour] = String(dateStr).slice(0, 10).split('-').map(Number)
    return new Date(annee, mois - 1, jour)
  }

  // Calcul des bornes YYYY-MM-DD selon la période sélectionnée
  const calculerBornes = () => {
    const aujourdhui = new Date()

    if (periode.value === 'aujourdhui') {
      const jour = versDateLocale(aujourdhui)
      return { du: jour, au: jour }
    }

    if (periode.value === '7jours') {
      const debut = new Date(aujourdhui)
      debut.setDate(debut.getDate() - 6)
      return { du: versDateLocale(debut), au: versDateLocale(aujourdhui) }
    }

    if (periode.value === 'personnalise' && dateDebut.value && dateFin.value) {
      return { du: dateDebut.value, au: dateFin.value }
    }

    // Par défaut : 30 derniers jours
    const debut = new Date(aujourdhui)
    debut.setDate(debut.getDate() - 29)
    return { du: versDateLocale(debut), au: versDateLocale(aujourdhui) }
  }

  // Normalise la réponse de /rapports/modes-paiement (tableau OU objet)
  const normaliserPaiements = (data) => {
    const resultat = { especes: 0, mobile_money: 0, carte: 0 }

    if (Array.isArray(data)) {
      data.forEach((item) => {
        const cleRaw = String(item?.mode ?? item?.methode ?? item?.type ?? item?._id ?? '').toLowerCase()
        const montant = Number(item?.total ?? item?.montant ?? item?.chiffreAffaires ?? 0)

        if (cleRaw.includes('espec')) resultat.especes += montant
        else if (cleRaw.includes('mobile') || cleRaw.includes('money')) resultat.mobile_money += montant
        else if (cleRaw.includes('carte') || cleRaw.includes('card')) resultat.carte += montant
      })
      return {
        especes: Math.round(resultat.especes * 100) / 100,
        mobile_money: Math.round(resultat.mobile_money * 100) / 100,
        carte: Math.round(resultat.carte * 100) / 100
      }
    }

    if (data && typeof data === 'object') {
      return {
        especes: Number(data.especes ?? 0),
        mobile_money: Number(data.mobile_money ?? data.mobileMoney ?? 0),
        carte: Number(data.carte ?? 0)
      }
    }

    return resultat
  }

  // Chargement des données agrégées depuis l'API
  const chargerDonnees = async () => {
    chargement.value = true
    erreur.value = null

    try {
      const { du, au } = calculerBornes()

      const [resVentes, resPlats, resResume, resPaiements] = await Promise.all([
        api.lire(`/rapports/ventes?du=${du}&au=${au}`),
        api.lire(`/rapports/plats-populaires?du=${du}&au=${au}&limite=5`),
        api.lire(`/rapports/resume?du=${du}&au=${au}`),
        api.lire(`/rapports/modes-paiement?du=${du}&au=${au}`)
      ])

      ventesParJour.value = Array.isArray(resVentes) ? resVentes : (resVentes?.data || [])
      platsPopulaires.value = Array.isArray(resPlats) ? resPlats : (resPlats?.data || [])

      const dataResume = resResume?.data || resResume || {}
      resumeJour.value = {
        chiffreAffaires: Number(dataResume.chiffreAffaires ?? dataResume.total ?? 0),
        nombreCommandes: Number(dataResume.nombreCommandes ?? dataResume.commandes ?? dataResume.nbCommandes ?? 0),
        panierMoyen: Number(dataResume.panierMoyen ?? dataResume.ticketMoyen ?? 0),
        nombreCouverts: Number(dataResume.nombreCouverts ?? dataResume.clientsServis ?? dataResume.couverts ?? 0)
      }

      const dataPaiements = resPaiements?.data ?? resPaiements
      modesPaiementApi.value = normaliserPaiements(dataPaiements)

      categoriesApi.value = Array.isArray(dataResume.ventesParCategorie)
        ? dataResume.ventesParCategorie
        : (Array.isArray(dataResume.categories) ? dataResume.categories : [])

      serveursApi.value = Array.isArray(dataResume.topServeurs)
        ? dataResume.topServeurs
        : (Array.isArray(dataResume.ventesParServeur) ? dataResume.ventesParServeur : [])
    } catch (err) {
      erreur.value = err?.data?.message || err?.message || "Erreur lors de la récupération des rapports via l'API."
      console.error(err)
    } finally {
      chargement.value = false
    }
  }

  // Libellé dynamique
  const libellePeriode = computed(() => {
    const { du, au } = calculerBornes()
    const options = { day: 'numeric', month: 'short', year: 'numeric' }

    if (periode.value === 'aujourdhui') {
      return `Aujourd'hui (${parserDateLocale(au).toLocaleDateString('fr-FR', options)})`
    }

    if (periode.value === 'personnalise' && dateDebut.value && dateFin.value) {
      return `${dateDebut.value} → ${dateFin.value}`
    }

    return `${parserDateLocale(du).toLocaleDateString('fr-FR', options)} → ${parserDateLocale(au).toLocaleDateString('fr-FR', options)}`
  })

  // CA total sur la période (somme des jours retournés par l'API)
  const chiffreAffairesTotal = computed(() => {
    if (ventesParJour.value.length > 0) {
      const total = ventesParJour.value.reduce((acc, j) => {
        return acc + Number(j?.chiffreAffaires ?? j?.total ?? 0)
      }, 0)
      return Math.round(total * 100) / 100
    }
    return resumeJour.value.chiffreAffaires
  })

  // Nombre de commandes sur toute la période
  const nombreCommandes = computed(() => {
    const getCmd = (j) => Number(j?.nombreCommandes ?? j?.commandes ?? j?.nbCommandes ?? j?.count ?? 0)
    const hasCmdField = ventesParJour.value.some(
      (j) =>
        j?.nombreCommandes !== undefined ||
        j?.commandes !== undefined ||
        j?.nbCommandes !== undefined ||
        j?.count !== undefined
    )

    if (ventesParJour.value.length > 0 && hasCmdField) {
      return ventesParJour.value.reduce((acc, j) => acc + getCmd(j), 0)
    }
    return resumeJour.value.nombreCommandes
  })

  const ticketMoyen = computed(() => {
    if (nombreCommandes.value === 0) return 0
    return Math.round((chiffreAffairesTotal.value / nombreCommandes.value) * 100) / 100
  })

  // Nombre de clients servis / couverts sur toute la période
  const nombreCouvertsTotal = computed(() => {
    const getCouverts = (j) => Number(j?.nombreCouverts ?? j?.clientsServis ?? j?.couverts ?? 0)
    const hasCouvertsField = ventesParJour.value.some(
      (j) =>
        j?.nombreCouverts !== undefined ||
        j?.clientsServis !== undefined ||
        j?.couverts !== undefined
    )

    if (ventesParJour.value.length > 0 && hasCouvertsField) {
      return ventesParJour.value.reduce((acc, j) => acc + getCouverts(j), 0)
    }
    return resumeJour.value.nombreCouverts
  })

  // CA par jour formaté pour les graphiques
  const caParJour = computed(() => {
    const jours = ['Dim', 'Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam']
    return ventesParJour.value.map((item) => {
      const dateIso = item?.date || item?.jour || ''
      const d = parserDateLocale(dateIso)
      const valTotale = Number(item?.chiffreAffaires ?? item?.total ?? 0)
      return {
        date: dateIso,
        libelle: !isNaN(d.getTime()) ? jours[d.getDay()] : dateIso,
        total: Math.round(valTotale * 100) / 100
      }
    })
  })

  // Top des plats retourné par /rapports/plats-populaires
  const topPlats = computed(() => {
    return platsPopulaires.value.map((p) => ({
      nom: p?.nom || 'Plat',
      quantite: Number(p?.quantite ?? 0),
      revenu: Number(p?.chiffreAffaires ?? p?.revenu ?? 0)
    }))
  })

  // Ventes par catégorie & par serveur (normalisés pour le template)
  const ventesParCategorie = computed(() => {
    return categoriesApi.value.map((c) => {
      const total = Number(c?.total ?? c?.chiffreAffaires ?? c?.montant ?? c?.revenu ?? 0)
      return {
        ...c,
        nom: c?.nom ?? c?.categorie ?? 'Autre',
        categorie: c?.categorie ?? c?.nom ?? 'Autre',
        quantite: Number(c?.quantite ?? 0),
        total,
        chiffreAffaires: total,
        montant: total,
        revenu: total
      }
    })
  })

  const topServeurs = computed(() => {
    return serveursApi.value.map((s) => {
      const nb = Number(s?.commandes ?? s?.nombreCommandes ?? s?.nbCommandes ?? s?.count ?? 0)
      const total = Number(s?.total ?? s?.chiffreAffaires ?? s?.montant ?? s?.revenu ?? s?.ca ?? 0)
      return {
        ...s,
        nom: s?.nom ?? 'Inconnu',
        commandes: nb,
        nombreCommandes: nb,
        nbCommandes: nb,
        total,
        chiffreAffaires: total,
        montant: total,
        revenu: total,
        ca: total
      }
    })
  })

  // Ventes par mode de paiement
  const ventesParPaiement = computed(() => modesPaiementApi.value)

  // Export CSV à partir des ventes agrégées
  const exporterCSV = () => {
    let csv = "Date;Chiffre d'affaires ($)\n"
    caParJour.value.forEach((j) => {
      csv += `"${j.date}";${j.total}\n`
    })
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.setAttribute('href', url)
    link.setAttribute('download', `rapport_ventes_${periode.value}.csv`)
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
  }

  // Recharger automatiquement quand la période change
  watch([periode, dateDebut, dateFin], () => {
    if (periode.value === 'personnalise' && (!dateDebut.value || !dateFin.value)) return
    chargerDonnees()
  })

  chargerDonnees()

  return {
    periode,
    dateDebut,
    dateFin,
    libellePeriode,
    chargement,
    erreur,
    chargerDonnees,
    chiffreAffairesTotal,
    nombreCommandes,
    nombreCouvertsTotal,
    ticketMoyen,
    caParJour,
    topPlats,
    ventesParCategorie,
    topServeurs,
    ventesParPaiement,
    exporterCSV
  }
}