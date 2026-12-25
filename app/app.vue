<script setup>
const { theme } = useTheme()

useHead({
  htmlAttrs: { lang: 'fr', 'data-theme': theme },
  titleTemplate: (titre) => (titre ? `${titre} · SmartResto` : 'SmartResto'),
}) 

const route = useRoute()
const layout = computed(() => choisirLayout(route.path))
</script>

<template>
  <NuxtLayout>
    <NuxtPage />
  </NuxtLayout>
  <UiNotification />
</template>
