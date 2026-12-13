<script setup lang="ts">
const { theme, sync, set } = useTheme()

onMounted(sync)

const dark = computed(() => theme.value === 'dark')
</script>

<template>
  <button
    type="button"
    class="button theme-toggle needs-js"
    :aria-pressed="dark"
    @click="set(dark ? 'light' : 'dark')"
  >
    <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
      <path fill="currentColor" d="M20.5 14.3A8.5 8.5 0 0 1 9.7 3.5a8.5 8.5 0 1 0 10.8 10.8Z" />
    </svg>
    Dark
  </button>
</template>

<style>
.theme-toggle[aria-pressed='true'] {
  --button-fill: var(--sunken);
}
</style>
