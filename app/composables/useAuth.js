// Authentification du personnel. Propriétaire : Gaël (module Personnel et rôles).
// Remplace la version provisoire du socle SANS CHANGER SON INTERFACE :
//
//   utilisateur              ref   { id, nom, email, role } ou null si personne n'est connecté
//   estConnecte              computed booléen (utilisateur ET jeton présents)
//   peut(chemin)             booléen : ce rôle a-t-il le droit d'ouvrir cette page ?
//                            Accepte '/plats', 'plats' ou une sous-page ('/plats/3').
//   seConnecter(email, mdp)  async -> { ok: true } ou { ok: false, erreur: 'message lisible' }
//   seDeconnecter()          vide la session et renvoie vers /connexion
//
// La connexion se fait sur le serveur (POST /auth/connexion) : le mot de passe est
// vérifié avec bcrypt côté API, le serveur renvoie un jeton JWT signé.
// Le jeton est gardé dans un cookie et envoyé par useApi à chaque requête.
// Le mot de passe n'est jamais gardé : ni dans l'état, ni dans les cookies.
// Les règles de droits d'affichage sont dans utils/permissions.js (fonctions pures, testées).
import { rolePeut, estRouteLibre } from '~/utils/permissions.js'

const HUIT_HEURES = 60 * 60 * 8

export function useAuth() {
  const { creer } = useApi()

  // Deux cookies : la session (infos affichables) et le jeton (preuve d'identité pour l'API).
  const options = { maxAge: HUIT_HEURES, sameSite: 'lax', path: '/' }
  const cookie = useCookie('smartresto-session', options)
  const jeton = useCookie('smartresto-jeton', options)
  const utilisateur = useState('smartresto-utilisateur', () => cookie.value ?? null)

  const estConnecte = computed(() => utilisateur.value !== null && Boolean(jeton.value))

  function peut(chemin) {
    if (!utilisateur.value) return estRouteLibre(chemin)
    return rolePeut(utilisateur.value.role, chemin)
  }

  async function seConnecter(email, motDePasse) {
    const adresse = String(email ?? '').trim().toLowerCase()
    if (!adresse || !motDePasse) {
      return { ok: false, erreur: 'Saisissez votre e-mail et votre mot de passe.' }
    }

    try {
      const reponse = await creer('/auth/connexion', { email: adresse, motDePasse })
      jeton.value = reponse.jeton
      utilisateur.value = reponse.utilisateur
      cookie.value = reponse.utilisateur
      return { ok: true }
    } catch (e) {
      if (e.statut === null) {
        return { ok: false, erreur: "Le serveur ne répond pas. Vérifiez que l'API est lancée (npm run api)." }
      }
      return { ok: false, erreur: e.message }
    }
  }

  function seDeconnecter() {
    utilisateur.value = null
    cookie.value = null
    jeton.value = null
    return navigateTo('/connexion?espace=administration')
  }

  return { utilisateur, estConnecte, peut, seConnecter, seDeconnecter }
}