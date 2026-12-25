// Thème de l'interface. Propriétaire : Traoré (socle).
// Le sombre (la maquette) est le thème par défaut.
export const THEMES = ['dark', 'light']

// Un cookie absent ou modifié à la main donne toujours un thème valide.
export function themeValide(valeur) {
  return THEMES.includes(valeur) ? valeur : 'dark'
}

export function autreTheme(theme) {
  return themeValide(theme) === 'dark' ? 'light' : 'dark'
}
