<script setup lang="ts">
import { formatLiteral } from '~/utils/pattern'

defineProps<{
  state: PatternState
}>()
</script>

<template>
  <p v-if="state.stale.value" class="stale-note">
    <template v-if="state.current.value">
      The panels show the last valid pattern, <code>{{ formatLiteral(state.current.value.literal.source, state.current.value.literal.flags) }}</code>, until this one is fixed.
    </template>
    <template v-else>
      The panels fill in once the pattern is valid.
    </template>
  </p>
</template>
