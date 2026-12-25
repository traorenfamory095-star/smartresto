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

  // Calcul des bornes YYYY-MM-DD selon la période sélectionnée
  const calculerBornes = () => {
    const aujourdhui = new Date()
    const versISO = (d) => d.toISOString().split('T')[0]

    if (periode.value === 'aujourdhui') {
      const jour = versISO(aujourdhui)
      return { du: jour, au: jour }
    }

    if (periode.value === '7jours') {
      const debut = new Date(aujourdhui)
      debut.setDate(debut.getDate() - 6)
      return { du: versISO(debut), au: versISO(aujourdhui) }
    }

    if (periode.value === 'personnalise' && dateDebut.value && dateFin.value) {
      return { du: dateDebut.value, au: dateFin.value }
    }

    // Par défaut : 30 derniers jours
    const debut = new Date(aujourdhui)
    debut.setDate(debut.getDate() - 29)
    return { du: versISO(debut), au: versISO(aujourdhui) }
  }

  // Chargement des données agrégées depuis l'API
  const chargerDonnees = async () => {
    chargement.value = true
    erreur.value = null

    try {
      const { du, au } = calculerBornes()

      const [resVentes, resPlats, resResume, resPaiements] = await Promise.all([
        api.get(`/rapports/ventes?du=${du}&au=${au}`),
        api.get(`/rapports/plats-populaires?du=${du}&au=${au}&limite=5`),
        api.get(`/rapports/resume?jour=${au}`),
        api.get(`/rapports/modes-paiement?du=${du}&au=${au}`)
      ])

      ventesParJour.value = Array.isArray(resVentes) ? resVentes : (resVentes?.data || [])
      platsPopulaires.value = Array.isArray(resPlats) ? resPlats : (resPlats?.data || [])

      const dataResume = resResume?.data || resResume || {}
      resumeJour.value = {
        chiffreAffaires: Number(dataResume.chiffreAffaires ?? dataResume.total ?? 0),
        nombreCommandes: Number(dataResume.nombreCommandes ?? dataResume.commandes ?? 0),
        panierMoyen: Number(dataResume.panierMoyen ?? dataResume.ticketMoyen ?? 0),
        nombreCouverts: Number(dataResume.nombreCouverts ?? 0)
      }

      const dataPaiements = resPaiements?.data || resPaiements || {}
      modesPaiementApi.value = {
        especes: Number(dataPaiements.especes ?? 0),
        mobile_money: Number(dataPaiements.mobile_money ?? 0),
        carte: Number(dataPaiements.carte ?? 0)
      }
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
      return `Aujourd'hui (${new Date(au).toLocaleDateString('fr-FR', options)})`
    }

    if (periode.value === 'personnalise' && dateDebut.value && dateFin.value) {
      return `${dateDebut.value} → ${dateFin.value}`
    }

    return `${new Date(du).toLocaleDateString('fr-FR', options)} → ${new Date(au).toLocaleDateString('fr-FR', options)}`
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

  const nombreCommandes = computed(() => {
    if (ventesParJour.value.length > 0 && ventesParJour.value.some(j => j?.nombreCommandes !== undefined)) {
      return ventesParJour.value.reduce((acc, j) => acc + Number(j?.nombreCommandes ?? 0), 0)
    }
    return resumeJour.value.nombreCommandes
  })

  const ticketMoyen = computed(() => {
    if (nombreCommandes.value === 0) return 0
    return Math.round((chiffreAffairesTotal.value / nombreCommandes.value) * 100) / 100
  })

  const nombreCouvertsTotal = computed(() => {
    if (ventesParJour.value.some(j => j?.nombreCouverts !== undefined)) {
      return ventesParJour.value.reduce((acc, j) => acc + Number(j?.nombreCouverts ?? 0), 0)
    }
    return resumeJour.value.nombreCouverts
  })

  // CA par jour formaté pour les graphiques
  const caParJour = computed(() => {
    const jours = ['Dim', 'Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam']
    return ventesParJour.value.map(item => {
      const dateIso = item?.date || item?.jour || ''
      const d = new Date(dateIso)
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
    return platsPopulaires.value.map(p => ({
      nom: p?.nom || 'Plat',
      quantite: Number(p?.quantite ?? 0),
      revenu: Number(p?.chiffreAffaires ?? p?.revenu ?? 0)
    }))
  })

  // Propriétés conservées pour la compatibilité de la page rapports
  const ventesParCategorie = computed(() => [])
  const topServeurs = computed(() => [])

  // Ventes par mode de paiement
  const ventesParPaiement = computed(() => modesPaiementApi.value)

  // Export CSV à partir des ventes agrégées
  const exporterCSV = () => {
    let csv = 'Date;Chiffre d\'affaires ($)\n'
    caParJour.value.forEach(j => {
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