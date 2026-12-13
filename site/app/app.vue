<script setup lang="ts">
const route = useRoute()
const { message } = useStatus()

useHead({
  titleTemplate: title => title ? `${title} · magic-regexp` : 'magic-regexp',
})
</script>

<template>
  <div class="app" :class="{ 'app-fill': route.meta.fill }">
    <a class="skip-link" href="#content">Skip to content</a>
    <TopBar />
    <NuxtPage />
    <SiteFooter v-if="!route.meta.fill" />
    <p role="status" class="visually-hidden">
      {{ message }}
    </p>
  </div>
</template>

<style>
.app {
  display: flex;
  flex-direction: column;
  min-height: 100dvh;
}

.app > main {
  flex: 1;
}

.app main:focus {
  outline: none;
}

@media (width >= 64rem) {
  .app-fill {
    height: 100dvh;
    overflow: hidden;
  }

  .app-fill > main {
    min-height: 0;
  }
}
</style>
