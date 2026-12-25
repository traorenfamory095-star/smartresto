<script setup>
// Passe du thème sombre au thème clair, et inversement.
const { estClair, basculer } = useTheme()
const libelle = computed(() => (estClair.value ? 'Passer au thème sombre' : 'Passer au thème clair'))
</script>

<template>
  <button type="button" class="bouton-theme" :aria-label="libelle" :title="libelle" @click="basculer">
    <LayoutIconeMenu :nom="estClair ? 'moon' : 'sun'" :taille="18" />
  </button>
</template>

<style scoped>
.bouton-theme {
  display: grid; place-items: center; flex-shrink: 0; width: 38px; height: 38px;
  background: transparent; border: 1px solid var(--line); border-radius: 12px;
  color: var(--mut); transition: .2s;
}
.bouton-theme:hover { color: var(--ink); border-color: var(--orange); }
@media (max-width: 900px) { .bouton-theme { width: 42px; height: 42px; } }
</style>
