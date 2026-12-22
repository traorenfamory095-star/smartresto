// Module Personnel. Propriétaire : Gaël.
// Fonctions pures (testées dans app/tests/personnel/) puis appels à l'API.

export const ROLES_PERSONNEL = [
  { valeur: 'admin', libelle: 'Admin' },
  { valeur: 'gerant', libelle: 'Gérant' },
  { valeur: 'serveur', libelle: 'Serveur' },
  { valeur: 'cuisinier', libelle: 'Cuisinier' },
  { valeur: 'caissier', libelle: 'Caissier' },
]

const LIBELLES_CHAMPS = { nom: 'Nom', email: 'E-mail', role: 'Rôle', motDePasse: 'Mot de passe', actif: 'Statut' }
const FORMAT_EMAIL = /^\S+@\S+\.\S+$/

// Renvoie { champ: 'message' } ; objet vide si tout est valide.
// Le mot de passe n'est contrôlé que s'il est requis (création) ou rempli (modification).
export function validerEmploye({ nom, email, role, motDePasse }, { motDePasseRequis = false } = {}) {
  const erreurs = {}
  if (String(nom ?? '').trim().length < 2) erreurs.nom = 'Le nom est obligatoire (2 caractères minimum).'
  if (!FORMAT_EMAIL.test(String(email ?? '').trim())) erreurs.email = 'Saisissez une adresse e-mail valide.'
  if (!ROLES_PERSONNEL.some((r) => r.valeur === role)) erreurs.role = 'Choisissez un rôle.'
  const mdp = String(motDePasse ?? '')
  if ((motDePasseRequis || mdp !== '') && (mdp.length < 4 || mdp.length > 72)) {
    erreurs.motDePasse = 'Le mot de passe doit contenir entre 4 et 72 caractères.'
  }
  return erreurs
}

// Seul un administrateur peut attribuer le rôle admin (même règle que le serveur).
export function rolesAttribuables(roleUtilisateur) {
  return roleUtilisateur === 'admin' ? ROLES_PERSONNEL : ROLES_PERSONNEL.filter((r) => r.valeur !== 'admin')
}

// Erreurs par champ renvoyées par le serveur : { details: { email: '...' } }
export function erreursChampsApi(e) {
  const details = e?.cause?.data?.details ?? e?.data?.details ?? e?.details
  if (!details || typeof details !== 'object' || Array.isArray(details)) return {}
  return Object.fromEntries(Object.entries(details).filter(([, texte]) => typeof texte === 'string'))
}

// Message unique et lisible : « E-mail : adresse e-mail invalide » ou le message du serveur.
export function messageErreurApi(e) {
  const lignes = Object.entries(erreursChampsApi(e)).map(([champ, texte]) => `${LIBELLES_CHAMPS[champ] ?? champ} : ${texte}`)
  return lignes.length ? lignes.join(' ') : (e?.message || 'Erreur inconnue.')
}

export function usePersonnel() {
  const api = useApi()
  return {
    lireEmploye: (id) => api.lire(`/employes/${id}`),
    modifierEmploye: (id, donnees) => api.modifier(`/employes/${id}`, donnees),
    supprimerEmploye: (id) => api.supprimer(`/employes/${id}`),
  }
}