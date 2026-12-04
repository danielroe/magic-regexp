<script setup lang="ts">
useHead({
  title: 'Playground has moved',
  link: [{ rel: 'canonical', href: '/play' }],
  noscript: [{ innerHTML: '<meta http-equiv="refresh" content="0; url=/play">', tagPosition: 'head' }],
  script: [{ innerHTML: `location.replace('/play'+location.hash)`, tagPosition: 'head' }],
})

onMounted(() => navigateTo(`/play${location.hash}`, { replace: true }))
</script>

<template>
  <main id="content" tabindex="-1" class="page">
    <h1>The playground has moved</h1>
    <p>
      It now lives at <NuxtLink to="/play">
        /play
      </NuxtLink>.
    </p>
  </main>
</template>
