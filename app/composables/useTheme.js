// Choix du thème clair ou sombre. Propriétaire : Traoré (socle).
//   const { theme, estClair, basculer } = useTheme()
// Le choix est gardé un an dans un cookie : le serveur le lit et envoie tout de suite
// la bonne couleur (pas d'éclair noir ou blanc au chargement).
// app.vue pose data-theme sur <html> ; les couleurs sont dans main.css et theme-clair.css.
const UN_AN = 60 * 60 * 24 * 365

export function useTheme() {
  const cookie = useCookie('smartresto-theme', { maxAge: UN_AN, sameSite: 'lax', path: '/' })
  const theme = useState('smartresto-theme', () => themeValide(cookie.value))
  const estClair = computed(() => theme.value === 'light')

  function basculer() {
    theme.value = autreTheme(theme.value)
    cookie.value = theme.value
  }

  return { theme, estClair, basculer }
}
